"""Офлайн-анализ видео: MediaPipe → JSONL поз. Вызывается из TypeScript."""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

import cv2

from pose import PoseDetector


def env_num(name: str, default, cast=float):
    raw = os.environ.get(name)
    if raw is None:
        return default
    try:
        return cast(raw)
    except (TypeError, ValueError):
        return default


def emit(payload: dict) -> None:
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--fps", type=float, default=8.0)
    parser.add_argument("--width", type=int, default=640)
    parser.add_argument("--height", type=int, default=360)
    args = parser.parse_args()

    cap = cv2.VideoCapture(args.input)
    if not cap.isOpened():
        emit({"error": f"Не открыть видео: {args.input}"})
        return 2

    fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0) or 25.0
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    every_n = max(1, int(round(fps / max(args.fps, 0.1))))
    total = max(1, frame_count // every_n) if frame_count else 1

    detector = PoseDetector(
        os.environ.get("MODEL_PATH", "models/pose_landmarker_lite.task"),
        num_poses=env_num("NUM_POSES", 2, int),
        min_detection=env_num("MIN_DETECTION", 0.5),
        min_presence=env_num("MIN_PRESENCE", 0.5),
        min_tracking=env_num("MIN_TRACKING", 0.5),
    )

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    frames_done = 0
    people_max = 0
    started = time.monotonic()

    try:
        with open(output, "w", encoding="utf-8") as fh:
            idx = 0
            while True:
                ok, frame = cap.read()
                if not ok or frame is None:
                    break
                if idx % every_n != 0:
                    idx += 1
                    continue
                t_ms = int(idx / fps * 1000)
                small = cv2.resize(frame, (args.width, args.height),
                                   interpolation=cv2.INTER_AREA)
                rgb = cv2.cvtColor(small, cv2.COLOR_BGR2RGB)
                result = detector.detect(rgb, t_ms)
                count = len(result.pose_landmarks) if result.pose_landmarks else 0
                people_max = max(people_max, count)
                poses = []
                if result.pose_landmarks:
                    for landmarks in result.pose_landmarks:
                        poses.append([
                            {
                                "x": round(p.x, 4),
                                "y": round(p.y, 4),
                                "z": round(p.z, 4),
                                "v": round(p.visibility, 4),
                            }
                            for p in landmarks
                        ])
                fh.write(json.dumps({
                    "t_ms": t_ms,
                    "frame_index": idx,
                    "people": count,
                    "poses": poses,
                }, ensure_ascii=False) + "\n")
                frames_done += 1
                if frames_done % 5 == 0:
                    emit({
                        "progress": min(0.99, frames_done / total),
                        "message": f"Кадр {frames_done}/{total}",
                    })
                idx += 1
    finally:
        detector.close()
        cap.release()

    emit({
        "result": {
            "frames_analyzed": frames_done,
            "people_max": people_max,
            "poses_path": str(output),
            "elapsed_ms": int((time.monotonic() - started) * 1000),
            "meta": {
                "fps": fps,
                "frame_count": frame_count,
                "every_n": every_n,
                "process_size": [args.width, args.height],
            },
        }
    })
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # noqa: BLE001
        emit({"error": str(exc)})
        sys.exit(1)
