"""Чтение видеофайла кадр за кадром (офлайн-анализ)."""
from __future__ import annotations

from pathlib import Path
from typing import Iterator, Optional, Tuple

import cv2
import numpy as np


class FileVideoReader:
    def __init__(self, path: str | Path) -> None:
        self.path = Path(path)
        self._cap: Optional[cv2.VideoCapture] = None

    def open(self) -> bool:
        self._cap = cv2.VideoCapture(str(self.path))
        return bool(self._cap and self._cap.isOpened())

    def meta(self) -> dict:
        if not self._cap:
            return {}
        fps = float(self._cap.get(cv2.CAP_PROP_FPS) or 0)
        frames = int(self._cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        w = int(self._cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        h = int(self._cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        duration_ms = int(frames / fps * 1000) if fps > 0 else 0
        return {
            "fps": fps,
            "frame_count": frames,
            "width": w,
            "height": h,
            "duration_ms": duration_ms,
        }

    def frames(self, every_n: int = 1) -> Iterator[Tuple[int, int, np.ndarray]]:
        """Yield (frame_index, t_ms, bgr_frame)."""
        if not self._cap:
            return
        fps = float(self._cap.get(cv2.CAP_PROP_FPS) or 25.0) or 25.0
        idx = 0
        while True:
            ok, frame = self._cap.read()
            if not ok or frame is None:
                break
            if idx % every_n == 0:
                t_ms = int(idx / fps * 1000)
                yield idx, t_ms, frame
            idx += 1

    def release(self) -> None:
        if self._cap is not None:
            self._cap.release()
            self._cap = None
