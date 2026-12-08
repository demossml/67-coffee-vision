"""Воркер камеры: RTSP → MediaPipe → JPEG (stdout) + метрики (stderr).

Протокол:
- stdout: 4 байта big-endian длины + JPEG-кадр (повторяется)
- stderr: строки "#META#<json>" с метриками/статусом
- stdin: JSON-команды (analysis_fps, process_width, process_height,
  jpeg_quality, pose_overlay, show_points, camera_id, stop)
"""
from __future__ import annotations

import json
import os
import resource
import struct
import sys
import threading
import time

import cv2

from pose import PoseDetector, draw_pose


def log_meta(**fields) -> None:
    try:
        print("#META#" + json.dumps(fields, ensure_ascii=False), file=sys.stderr, flush=True)
    except (BrokenPipeError, OSError):
        pass


def env_num(name: str, default, cast=float):
    raw = os.environ.get(name)
    if raw is None:
        return default
    try:
        return cast(raw)
    except (TypeError, ValueError):
        return default


class Commands:
    """Настройки, которые можно менять из TypeScript на лету."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._values = {
            "analysis_fps": env_num("ANALYSIS_FPS", 8.0),
            "process_width": env_num("PROCESS_WIDTH", 640, int),
            "process_height": env_num("PROCESS_HEIGHT", 360, int),
            "jpeg_quality": env_num("JPEG_QUALITY", 85, int),
            "pose_overlay": os.environ.get("POSE_OVERLAY", "1") != "0",
            "show_points": os.environ.get("SHOW_POINTS", "1") != "0",
            "camera_id": env_num("CAMERA_ID", 1, int),
        }
        self.stop = False

    def get(self, key: str):
        with self._lock:
            return self._values.get(key)

    def snapshot(self) -> dict:
        with self._lock:
            return dict(self._values)

    def apply(self, message: dict) -> None:
        with self._lock:
            if message.get("stop"):
                self.stop = True
            for key in ("analysis_fps", "process_width", "process_height",
                        "jpeg_quality", "pose_overlay", "show_points", "camera_id"):
                if key in message:
                    self._values[key] = message[key]

    def stopped(self) -> bool:
        with self._lock:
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


def emit_frame(jpeg: bytes) -> None:
    try:
        sys.stdout.buffer.write(struct.pack(">I", len(jpeg)) + jpeg)
        sys.stdout.buffer.flush()
    except (BrokenPipeError, OSError):
        pass


def main() -> None:
    commands = Commands()
    threading.Thread(target=read_stdin, args=(commands,), daemon=True).start()

    model_path = os.environ.get("MODEL_PATH", "models/pose_landmarker_lite.task")
    num_poses = env_num("NUM_POSES", 2, int)
    min_detection = env_num("MIN_DETECTION", 0.5)
    min_presence = env_num("MIN_PRESENCE", 0.5)
    min_tracking = env_num("MIN_TRACKING", 0.5)
    camera_urls = json.loads(os.environ.get("CAMERA_URLS", "{}"))

    detector = PoseDetector(
        model_path,
        num_poses=num_poses,
        min_detection=min_detection,
        min_presence=min_presence,
        min_tracking=min_tracking,
    )

    cap = None
    current_url = None
    current_camera = commands.get("camera_id")
    src_n = 0
    src_t = time.monotonic()
    proc_n = 0
    proc_t = time.monotonic()
    src_fps = 0.0
    proc_fps = 0.0
    inference_ms = 0.0
    last_proc = 0.0
    people = 0
    error = None
    status = "connecting"

    try:
        while not commands.stopped():
            snapshot = commands.snapshot()
            camera_id = snapshot["camera_id"]
            url = camera_urls.get(str(camera_id))
            if url is None:
                log_meta(status=f"no url for camera {camera_id}", camera_id=camera_id,
                         people=people, src_fps=src_fps, proc_fps=proc_fps,
                         inference_ms=inference_ms, error=error)
                time.sleep(2)
                continue

            if cap is not None and (url != current_url or not cap.isOpened()):
                cap.release()
                cap = None

            if cap is None:
                status = "connecting"
                log_meta(status=status, camera_id=camera_id)
                cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
                if not cap.isOpened():
                    cap.release()
                    cap = None
                    status = "connect failed, retrying"
                    log_meta(status=status, camera_id=camera_id, error=error)
                    time.sleep(3)
                    continue
                cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
                current_url = url
                current_camera = camera_id
                src_n = 0
                src_t = time.monotonic()
                proc_n = 0
                proc_t = time.monotonic()
                last_proc = 0.0
                status = "connected"
                log_meta(status=status, camera_id=camera_id)

            ok, frame = cap.read()
            if not ok or frame is None:
                cap.release()
                cap = None
                status = "stream dropped, reconnecting"
                log_meta(status=status, camera_id=camera_id)
                time.sleep(2)
                continue

            now = time.monotonic()
            src_n += 1
            if now - src_t >= 1.0:
                src_fps = src_n / (now - src_t)
                src_t = now
                src_n = 0

            interval = 1.0 / max(0.1, float(snapshot["analysis_fps"]))
            threshold = interval
            if src_fps > 0:
                threshold = max(0.0, interval - 0.5 / src_fps)

            if now - last_proc >= threshold:
                last_proc = now
                width = int(snapshot["process_width"])
                height = int(snapshot["process_height"])
                t0 = time.monotonic()
                small = cv2.resize(frame, (width, height), interpolation=cv2.INTER_AREA)
                rgb = cv2.cvtColor(small, cv2.COLOR_BGR2RGB)
                result = detector.detect(rgb, int(now * 1000))
                inference_ms = (time.monotonic() - t0) * 1000

                out = small.copy()
                people = len(result.pose_landmarks) if result.pose_landmarks else 0
                if result.pose_landmarks and snapshot["pose_overlay"]:
                    for landmarks in result.pose_landmarks:
                        draw_pose(out, landmarks, width, height,
                                  show_points=bool(snapshot["show_points"]))
                quality = int(snapshot["jpeg_quality"])
                ok_jpeg, buf = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, quality])
                if ok_jpeg:
                    emit_frame(buf.tobytes())

                proc_n += 1
                if now - proc_t >= 1.0:
                    proc_fps = proc_n / (now - proc_t)
                    proc_t = now
                    proc_n = 0

                rss_mb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
                rss_mb = rss_mb / (1024 * 1024) if sys.platform == "darwin" else rss_mb / 1024
                log_meta(
                    status=status,
                    camera_id=current_camera,
                    people=people,
                    src_fps=round(src_fps, 1),
                    proc_fps=round(proc_fps, 1),
                    inference_ms=round(inference_ms, 1),
                    rss_mb=round(rss_mb, 1),
                    error=error,
                )
            else:
                time.sleep(0.01)
    finally:
        if cap is not None:
            cap.release()
        detector.close()
        log_meta(status="stopped", camera_id=current_camera, people=0,
                 src_fps=0.0, proc_fps=0.0, inference_ms=0.0)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
