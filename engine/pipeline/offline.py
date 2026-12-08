"""Офлайн-анализ видеофайла: поза по реальным t_ms → JSONL + meta."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Callable, Optional

import cv2
import numpy as np

from engine.pipeline.overlay import PoseDetector, draw_pose
from engine.sources.file_reader import FileVideoReader


def analyze_video_file(
    video_path: Path,
    settings: Any,
    out_poses_path: Path,
    progress: Optional[Callable[[float, str], None]] = None,
    max_fps: float = 2.0,
) -> dict:
    reader = FileVideoReader(video_path)
    if not reader.open():
        raise RuntimeError(f"Не открыть видео: {video_path}")
    meta = reader.meta()
    fps = meta.get("fps") or 25.0
    every_n = max(1, int(round(fps / max_fps))) if fps > 0 else 1
    detector = PoseDetector(settings)
    out_poses_path.parent.mkdir(parents=True, exist_ok=True)
    frames_done = 0
    people_max = 0
    total = max(1, (meta.get("frame_count") or 1) // every_n)

    try:
        with open(out_poses_path, "w", encoding="utf-8") as f:
            for idx, t_ms, frame in reader.frames(every_n=every_n):
                w, h = settings.process_width, settings.process_height
                small = cv2.resize(frame, (w, h), interpolation=cv2.INTER_AREA)
                rgb = cv2.cvtColor(small, cv2.COLOR_BGR2RGB)
                result = detector.detect(rgb, int(1000 / max(max_fps, 0.1)))
                count = len(result.pose_landmarks) if result.pose_landmarks else 0
                people_max = max(people_max, count)
                items = []
                if result.pose_landmarks:
                    for lm_list in result.pose_landmarks:
                        items.append(
                            [
                                {
                                    "x": round(p.x, 4),
                                    "y": round(p.y, 4),
                                    "z": round(p.z, 4),
                                    "v": round(p.visibility, 4),
                                }
                                for p in lm_list
                            ]
                        )
                rec = {
                    "t_ms": t_ms,
                    "frame_index": idx,
                    "people": count,
                    "poses": items,
                }
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
                frames_done += 1
                if progress and frames_done % 5 == 0:
                    progress(min(0.99, frames_done / total), f"Кадр {frames_done}/{total}")
    finally:
        detector.close()
        reader.release()

    if progress:
        progress(1.0, "Анализ завершён")
    return {
        "frames_analyzed": frames_done,
        "people_max": people_max,
        "poses_path": str(out_poses_path),
        "meta": meta,
    }


def extract_thumbnail(video_path: Path, out_path: Path, at_ms: int = 500) -> bool:
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return False
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0) or 25.0
    frame_idx = int(at_ms / 1000 * fps)
    cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
    ok, frame = cap.read()
    cap.release()
    if not ok or frame is None:
        return False
    out_path.parent.mkdir(parents=True, exist_ok=True)
    small = cv2.resize(frame, (320, 180), interpolation=cv2.INTER_AREA)
    return bool(cv2.imwrite(str(out_path), small))
