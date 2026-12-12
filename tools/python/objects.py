"""MediaPipe Object Detector: нормализованные bbox для live-воркера."""
from __future__ import annotations

from typing import Iterable

import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision


def normalize_detections(detections: Iterable[object], width: int, height: int) -> list[dict]:
    """Result.detections → [{label, score, bbox:[x,y,w,h]}] в долях кадра."""
    if width <= 0 or height <= 0:
        return []
    items: list[dict] = []
    for det in detections:
        box = getattr(det, "bounding_box", None)
        categories = getattr(det, "categories", None) or []
        if box is None or not categories:
            continue
        cat = categories[0]
        origin_x = float(getattr(box, "origin_x", getattr(box, "x", 0.0)))
        origin_y = float(getattr(box, "origin_y", getattr(box, "y", 0.0)))
        items.append(
            {
                "label": str(getattr(cat, "category_name", None) or "object"),
                "score": float(getattr(cat, "score", 0.0)),
                "bbox": [
                    max(0.0, min(1.0, origin_x / width)),
                    max(0.0, min(1.0, origin_y / height)),
                    max(0.0, min(1.0, box.width / width)),
                    max(0.0, min(1.0, box.height / height)),
                ],
            }
        )
    return items


class ObjectDetector:
    """Object Detector wrapper (VIDEO mode)."""

    def __init__(
        self,
        model_path: str,
        max_results: int = 10,
        min_score: float = 0.3,
        delegate: str = "CPU",
    ) -> None:
        options = vision.ObjectDetectorOptions(
            base_options=mp_python.BaseOptions(model_asset_path=model_path),
            running_mode=vision.RunningMode.VIDEO,
            max_results=max(1, max_results),
            score_threshold=float(min_score),
        )
        self._detector = vision.ObjectDetector.create_from_options(options)
        self._timestamp_ms = 0
        self.delegate = delegate

    def detect(self, rgb, timestamp_ms: int) -> list[dict]:
        if timestamp_ms <= self._timestamp_ms:
            timestamp_ms = self._timestamp_ms + 1
        height, width = rgb.shape[:2]
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        result = self._detector.detect_for_video(image, timestamp_ms)
        self._timestamp_ms = timestamp_ms
        return normalize_detections(result.detections or [], width, height)

    def close(self) -> None:
        self._detector.close()
