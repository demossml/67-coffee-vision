"""Локальный ASR: WAV → JSON с таймкодами. Без облака."""
from __future__ import annotations

import argparse
import json
import sys


def emit(payload: dict) -> None:
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--model", default="small")
    parser.add_argument("--language", default="ru")
    args = parser.parse_args()

    try:
        from faster_whisper import WhisperModel
    except Exception as exc:  # noqa: BLE001
        emit({"result": {"ok": False, "error": f"faster-whisper недоступен: {exc}"}})
        return 2

    try:
        model = WhisperModel(args.model, device="auto", compute_type="int8")
        segments, info = model.transcribe(
            args.input,
            language=args.language,
            vad_filter=True,
            word_timestamps=True,
        )
        items = []
        texts = []
        for segment in segments:
            text = str(segment.text).strip()
            if not text:
                continue
            texts.append(text)
            items.append({
                "start_ms": int(segment.start * 1000),
                "end_ms": int(segment.end * 1000),
                "text": text,
                "confidence": None,
            })
        emit({
            "result": {
                "ok": True,
                "text": " ".join(texts),
                "language": getattr(info, "language", args.language),
                "model": args.model,
                "segments": items,
            }
        })
        return 0
    except Exception as exc:  # noqa: BLE001
        emit({"result": {"ok": False, "error": str(exc)}})
        return 1


if __name__ == "__main__":
    sys.exit(main())
