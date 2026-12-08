"""MediaPipe Pose Landmarker Lite — обнаружение 33 ключевых точек."""
import cv2

import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

# Соединения 33 точек скелета (стандартные пары индексов MediaPipe Pose)
POSE_CONNECTIONS = [
    (0, 1), (1, 2), (2, 3), (3, 7), (0, 4), (4, 5), (5, 6), (6, 8),
    (9, 10), (11, 12), (11, 13), (13, 15), (15, 17), (15, 19), (15, 21),
    (17, 19), (12, 14), (14, 16), (16, 18), (16, 20), (16, 22), (18, 20),
    (11, 23), (12, 24), (23, 24), (23, 25), (24, 26), (25, 27), (26, 28),
    (27, 29), (28, 30), (29, 31), (30, 32), (27, 31), (28, 32),
]

# Ключевые точки, которые подсвечиваем отдельно (нос, плечи, бёдра)
KEY_JOINTS = {0, 11, 12, 23, 24}

# Палитра 6.7 COFFEE
COLOR_SKELETON = (0, 47, 167)      # #002FA7 (синий, BGR)
COLOR_KEY_JOINT = (0, 31, 107)     # #001F6B (тёмно-синий, BGR)
COLOR_POINT = (255, 236, 230)      # #E6ECFF (светло-голубой, BGR)


class PoseDetector:
    """Обёртка над MediaPipe PoseLandmarker (Tasks API, VIDEO-режим)."""

    def __init__(self, settings) -> None:
        options = vision.PoseLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=settings.model_path),
            running_mode=vision.RunningMode.VIDEO,
            num_poses=settings.num_poses,
            min_pose_detection_confidence=settings.min_pose_detection_confidence,
            min_pose_presence_confidence=settings.min_pose_presence_confidence,
            min_tracking_confidence=settings.min_tracking_confidence,
        )
        self._landmarker = vision.PoseLandmarker.create_from_options(options)
        self._timestamp_ms = 0

    def detect(self, rgb, interval_ms: int):
        """Прогон по одному кадру (VIDEO-режим: нужен монотонно растущий timestamp)."""
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        result = self._landmarker.detect_for_video(mp_image, self._timestamp_ms)
        self._timestamp_ms += interval_ms
        return result

    def close(self) -> None:
        self._landmarker.close()


def draw_pose(frame, landmarks, width: int, height: int, show_points: bool = True):
    """Рисует скелет и точки на кадре (in-place)."""
    pts = {}
    for i, lm in enumerate(landmarks):
        cx = max(0, min(width - 1, int(lm.x * width)))
        cy = max(0, min(height - 1, int(lm.y * height)))
        pts[i] = (cx, cy)

    for a, b in POSE_CONNECTIONS:
        if a in pts and b in pts:
            cv2.line(frame, pts[a], pts[b], COLOR_SKELETON, 2, cv2.LINE_AA)

    if show_points:
        for i, (cx, cy) in pts.items():
            color = COLOR_KEY_JOINT if i in KEY_JOINTS else COLOR_POINT
            cv2.circle(frame, (cx, cy), 3, color, -1, cv2.LINE_AA)

    return frame
