"""Аудиоворкер: микрофон → ring buffer → VAD → WAV по триггеру.

stdin: JSON-команды {"audio_start":true,...} / {"audio_stop":true}
stdout: #AUDIO#{...} — старт/закрытие сессии, путь к WAV
stderr: #META#{...} — статус и ошибки
"""
from __future__ import annotations

import json
import os
import queue
import subprocess
import sys
import threading
import time
import wave
from collections import deque
from pathlib import Path

import numpy as np

try:
    import sounddevice as sd
except Exception:  # noqa: BLE001
    sd = None


SAMPLE_RATE = int(os.environ.get("AUDIO_SAMPLE_RATE", "16000"))
BLOCK_MS = 20
BLOCK_SAMPLES = SAMPLE_RATE * BLOCK_MS // 1000
AUDIO_DIR = Path(os.environ.get("AUDIO_DIR", "data/audio"))
SOURCE_ID = os.environ.get("AUDIO_SOURCE_ID", "1")
def parse_device(value: str):
    raw = value.strip()
    if not raw:
        return None
    return int(raw) if raw.isdigit() else raw


DEVICE = parse_device(os.environ.get("AUDIO_DEVICE", ""))
INPUT = os.environ.get("AUDIO_INPUT", "")
SILENCE_RMS = float(os.environ.get("AUDIO_SILENCE_RMS", "0.012"))
PRE_ROLL_MS = int(os.environ.get("AUDIO_PRE_ROLL_MS", "20000"))
SILENCE_MS = int(os.environ.get("AUDIO_SILENCE_MS", "4000"))
MIN_MS = int(os.environ.get("AUDIO_MIN_MS", "1200"))


def emit(kind: str, payload: dict) -> None:
    stream = sys.stdout if kind == "AUDIO" else sys.stderr
    try:
        print(f"#{kind}#{json.dumps(payload, ensure_ascii=False)}", file=stream, flush=True)
    except (BrokenPipeError, OSError):
        pass


class Commands:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.stop = False
        self.start_request: dict | None = None
        self.stop_request = False

    def apply(self, message: dict) -> None:
        with self.lock:
            if message.get("stop"):
                self.stop = True
            if message.get("audio_start"):
                self.start_request = message
            if message.get("audio_stop"):
                self.stop_request = True

    def take_start(self) -> dict | None:
        with self.lock:
            request = self.start_request
            self.start_request = None
            return request

    def take_stop(self) -> bool:
        with self.lock:
            value = self.stop_request
            self.stop_request = False
            return value

    def stopped(self) -> bool:
        with self.lock:
            return self.stop


def read_stdin(commands: Commands) -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            message = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(message, dict):
            commands.apply(message)


class Session:
    def __init__(self, session_id: str, pre_roll: deque, pre_roll_ms: int) -> None:
        self.id = session_id
        self.started = time.time()
        self.frames: list[np.ndarray] = list(pre_roll)
        self.silence_ms = 0
        self.duration_ms = 0
        self.pre_roll_ms = pre_roll_ms
        self.closed = False

    def add(self, block: np.ndarray) -> tuple[bool, bool]:
        self.frames.append(block.copy())
        self.duration_ms += BLOCK_MS
        rms = float(np.sqrt(np.mean(block.astype(np.float32) ** 2)) / 32768.0)
        if rms < SILENCE_RMS:
            self.silence_ms += BLOCK_MS
        else:
            self.silence_ms = 0
        should_close = self.duration_ms >= MIN_MS and self.silence_ms >= SILENCE_MS
        return should_close, rms >= SILENCE_RMS


def write_wav(path: Path, frames: list[np.ndarray]) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(SAMPLE_RATE)
        for block in frames:
            handle.writeframes(block.astype(np.int16).tobytes())
    return path.stat().st_size


def run_file() -> int:
    session = Session(f"afile_{int(time.time() * 1000)}", deque(), 0)
    emit("AUDIO", {
        "event": "session_started",
        "session_id": session.id,
        "source_id": SOURCE_ID,
        "camera_id": None,
        "zone_id": None,
        "pre_roll_ms": 0,
    })
    proc = subprocess.Popen(
        ["ffmpeg", "-loglevel", "error", "-i", INPUT, "-f", "s16le", "-ac", "1", "-ar", str(SAMPLE_RATE), "-"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        while True:
            raw = proc.stdout.read(BLOCK_SAMPLES * 2) if proc.stdout else b""
            if not raw:
                break
            block = np.frombuffer(raw, dtype=np.int16)
            if block.size == 0:
                break
            session.add(block)
    finally:
        if proc.poll() is None:
            proc.terminate()
        path = AUDIO_DIR / str(SOURCE_ID) / f"{session.id}.wav"
        size = write_wav(path, session.frames)
        emit("AUDIO", {
            "event": "session_closed",
            "session_id": session.id,
            "source_id": SOURCE_ID,
            "wav_key": str(path),
            "duration_ms": max(BLOCK_MS, len(session.frames) * BLOCK_MS),
            "bytes": size,
            "silence_ms": session.silence_ms,
        })
    return 0


def main() -> int:
    if INPUT:
        return run_file()
    if sd is None:
        emit("META", {"audio_error": "sounddevice не установлен"})
        return 2

    commands = Commands()
    threading.Thread(target=read_stdin, args=(commands,), daemon=True).start()
    ring_len = max(1, PRE_ROLL_MS // BLOCK_MS)
    ring: deque = deque(maxlen=ring_len)
    blocks: "queue.Queue[np.ndarray]" = queue.Queue()

    def callback(indata, frames, time_info, status) -> None:  # noqa: ANN001
        if status:
            emit("META", {"audio_status": str(status)})
        blocks.put(indata[:, 0].copy())

    stream = None
    try:
        stream = sd.InputStream(
            samplerate=SAMPLE_RATE,
            blocksize=BLOCK_SAMPLES,
            channels=1,
            dtype="int16",
            device=DEVICE,
            callback=callback,
        )
        stream.start()
        emit("META", {"audio": "started", "source_id": SOURCE_ID, "device": str(DEVICE or "default")})
    except Exception as exc:  # noqa: BLE001
        emit("META", {"audio_error": str(exc)})
        return 3

    session: Session | None = None
    try:
        while not commands.stopped():
            try:
                block = blocks.get(timeout=0.5)
            except queue.Empty:
                block = None
            request = commands.take_start()
            if request and session is None:
                session = Session(str(request.get("session_id") or f"a_{int(time.time() * 1000)}"), ring, PRE_ROLL_MS)
                emit("AUDIO", {
                    "event": "session_started",
                    "session_id": session.id,
                    "source_id": SOURCE_ID,
                    "camera_id": request.get("camera_id"),
                    "zone_id": request.get("zone_id"),
                    "pre_roll_ms": PRE_ROLL_MS,
                })
            if commands.take_stop() and session is not None:
                session.closed = True
            if block is not None:
                ring.append(block)
                if session is not None and not session.closed:
                    should_close, voiced = session.add(block)
                    if voiced:
                        pass
                    if should_close:
                        session.closed = True
            if session is not None and session.closed:
                path = AUDIO_DIR / str(SOURCE_ID) / f"{session.id}.wav"
                size = write_wav(path, session.frames)
                duration_ms = max(BLOCK_MS, len(session.frames) * BLOCK_MS)
                emit("AUDIO", {
                    "event": "session_closed",
                    "session_id": session.id,
                    "source_id": SOURCE_ID,
                    "wav_key": str(path),
                    "duration_ms": duration_ms,
                    "bytes": size,
                    "silence_ms": session.silence_ms,
                })
                session = None
    finally:
        if stream is not None:
            stream.stop()
            stream.close()
        emit("META", {"audio": "stopped", "source_id": SOURCE_ID})
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # noqa: BLE001
        emit("META", {"audio_error": str(exc)})
        sys.exit(1)
