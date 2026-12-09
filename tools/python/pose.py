"""MediaPipe multi-detector toolkit for EdgeVision Studio.

Supports:
- Pose Landmarker
- Hand Landmarker
- Face Landmarker (optional)

All confidence thresholds and counts are configurable at construction time.
"""
from __future__ import annotations

import cv2
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision
from typing import Any

POSE_CONNECTIONS = [
    (0, 1), (1, 2), (2, 3), (3, 7), (0, 4), (4, 5), (5, 6), (6, 8),
    (9, 10), (11, 12), (11, 13), (13, 15), (15, 17), (15, 19), (15, 21),
    (17, 19), (12, 14), (14, 16), (16, 18), (16, 20), (16, 22), (18, 20),
    (11, 23), (12, 24), (23, 24), (23, 25), (24, 26), (25, 27), (26, 28),
    (27, 29), (28, 30), (29, 31), (30, 32), (27, 31), (28, 32),
]

HAND_CONNECTIONS = [
    (0, 1), (1, 2), (2, 3), (3, 4),
    (0, 5), (5, 6), (6, 7), (7, 8),
    (5, 9), (9, 10), (10, 11), (11, 12),
    (9, 13), (13, 14), (14, 15), (15, 16),
    (13, 17), (0, 17), (17, 18), (18, 19), (19, 20),
]

KEY_JOINTS = {0, 11, 12, 23, 24}

# Neutral modern palette (BGR)
COLOR_SKELETON = (99, 102, 241)      # indigo-ish
COLOR_KEY_JOINT = (129, 140, 248)
COLOR_POINT = (226, 232, 240)
COLOR_HAND = (34, 197, 94)           # green
COLOR_FACE = (251, 146, 60)          # orange


class PoseDetector:
    """Pose Landmarker wrapper (VIDEO mode)."""

    def __init__(
        self,
        model_path: str,
        num_poses: int = 2,
        min_detection: float = 0.5,
        min_presence: float = 0.5,
        min_tracking: float = 0.5,
    ) -> None:
        options = vision.PoseLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=model_path),
            running_mode=vision.RunningMode.VIDEO,
            num_poses=num_poses,
            min_pose_detection_confidence=min_detection,
            min_pose_presence_confidence=min_presence,
            min_tracking_confidence=min_tracking,
        )
        self._landmarker = vision.PoseLandmarker.create_from_options(options)
        self._timestamp_ms = 0

    def detect(self, rgb, timestamp_ms: int):
        if timestamp_ms <= self._timestamp_ms:
            timestamp_ms = self._timestamp_ms + 1
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        result = self._landmarker.detect_for_video(mp_image, timestamp_ms)
        self._timestamp_ms = timestamp_ms
        return result

    def close(self) -> None:
        self._landmarker.close()


class HandDetector:
    """Hand Landmarker wrapper."""

    def __init__(
        self,
        model_path: str,
        num_hands: int = 2,
        min_detection: float = 0.5,
        min_presence: float = 0.5,
        min_tracking: float = 0.5,
        delegate: str = "CPU",
    ) -> None:
        self.delegate = "CPU"
        self._landmarker = self._create(
            model_path, num_hands, min_detection, min_presence, min_tracking,
            "GPU" if delegate.upper() == "GPU" else "CPU",
        )

    def _create(self, model_path, num_hands, min_detection, min_presence, min_tracking, delegate):
        try:
            from mediapipe.tasks.python.core.base_options import BaseOptions as CoreOptions
            base = mp_python.BaseOptions(
                model_asset_path=model_path,
                delegate=CoreOptions.Delegate.GPU if delegate == "GPU" else CoreOptions.Delegate.CPU,
            )
            landmarker = vision.HandLandmarker.create_from_options(
                vision.HandLandmarkerOptions(
                    base_options=base,
                    running_mode=vision.RunningMode.VIDEO,
                    num_hands=num_hands,
                    min_hand_detection_confidence=min_detection,
                    min_hand_presence_confidence=min_presence,
                    min_tracking_confidence=min_tracking,
                )
            )
            self.delegate = delegate
            return landmarker
        except Exception:
            if delegate != "GPU":
                raise
            self.delegate = "CPU"
            base = mp_python.BaseOptions(model_asset_path=model_path)
            return vision.HandLandmarker.create_from_options(
                vision.HandLandmarkerOptions(
                    base_options=base,
                    running_mode=vision.RunningMode.VIDEO,
                    num_hands=num_hands,
                    min_hand_detection_confidence=min_detection,
                    min_hand_presence_confidence=min_presence,
                    min_tracking_confidence=min_tracking,
                )
            )
        self._timestamp_ms = 0

    def detect(self, rgb, timestamp_ms: int):
        if timestamp_ms <= self._timestamp_ms:
            timestamp_ms = self._timestamp_ms + 1
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        result = self._landmarker.detect_for_video(mp_image, timestamp_ms)
        self._timestamp_ms = timestamp_ms
        return result

    def close(self) -> None:
        self._landmarker.close()


class FaceDetector:
    """Face Landmarker wrapper (lightweight)."""

    def __init__(
        self,
        model_path: str,
        num_faces: int = 1,
        min_detection: float = 0.5,
        min_presence: float = 0.5,
        min_tracking: float = 0.5,
    ) -> None:
        options = vision.FaceLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=model_path),
            running_mode=vision.RunningMode.VIDEO,
            num_faces=num_faces,
            min_face_detection_confidence=min_detection,
            min_face_presence_confidence=min_presence,
            min_tracking_confidence=min_tracking,
            output_face_blendshapes=False,
            output_facial_transformation_matrixes=False,
        )
        self._landmarker = vision.FaceLandmarker.create_from_options(options)
        self._timestamp_ms = 0

    def detect(self, rgb, timestamp_ms: int):
        if timestamp_ms <= self._timestamp_ms:
            timestamp_ms = self._timestamp_ms + 1
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        result = self._landmarker.detect_for_video(mp_image, timestamp_ms)
        self._timestamp_ms = timestamp_ms
        return result

    def close(self) -> None:
        self._landmarker.close()


def draw_pose(frame, landmarks, width: int, height: int, show_points: bool = True, thickness: int = 2, radius: int = 3):
    """Draw pose skeleton + points (in-place)."""
    pts = {}
    for i, lm in enumerate(landmarks):
        cx = max(0, min(width - 1, int(lm.x * width)))
        cy = max(0, min(height - 1, int(lm.y * height)))
        pts[i] = (cx, cy)

    for a, b in POSE_CONNECTIONS:
        if a in pts and b in pts:
            cv2.line(frame, pts[a], pts[b], COLOR_SKELETON, thickness, cv2.LINE_AA)

    if show_points:
        for i, (cx, cy) in pts.items():
            color = COLOR_KEY_JOINT if i in KEY_JOINTS else COLOR_POINT
            cv2.circle(frame, (cx, cy), radius, color, -1, cv2.LINE_AA)
    return frame


def draw_hand(frame, landmarks, width: int, height: int, thickness: int = 2, radius: int = 2):
    pts = {}
    for i, lm in enumerate(landmarks):
        cx = max(0, min(width - 1, int(lm.x * width)))
        cy = max(0, min(height - 1, int(lm.y * height)))
        pts[i] = (cx, cy)
    for a, b in HAND_CONNECTIONS:
        if a in pts and b in pts:
            cv2.line(frame, pts[a], pts[b], COLOR_HAND, thickness, cv2.LINE_AA)
    for (cx, cy) in pts.values():
        cv2.circle(frame, (cx, cy), radius, COLOR_HAND, -1, cv2.LINE_AA)
    return frame


def draw_face(frame, landmarks, width: int, height: int, radius: int = 1):
    """Draw a subset of face landmarks for visual feedback."""
    for lm in landmarks[::4]:  # subsample for performance
        cx = max(0, min(width - 1, int(lm.x * width)))
        cy = max(0, min(height - 1, int(lm.y * height)))
        cv2.circle(frame, (cx, cy), radius, COLOR_FACE, -1, cv2.LINE_AA)
    return frame


def pose_bbox(landmarks, min_visibility: float = 0.3):
    points = [p for p in landmarks if getattr(p, "visibility", 0.0) >= min_visibility]
    if not points:
        return None
    xs = [max(0.0, min(1.0, p.x)) for p in points]
    ys = [max(0.0, min(1.0, p.y)) for p in points]
    return (min(xs), min(ys), max(xs), max(ys))
