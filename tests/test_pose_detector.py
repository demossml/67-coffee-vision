import os
import unittest

import numpy as np

from app.config import Settings
from app.pose_detector import POSE_CONNECTIONS, PoseDetector, draw_pose

MODEL = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "models",
    "pose_landmarker_lite.task",
)


class _FakeLM:
    """Минимальный заменитель NormalizedLandmark для теста отрисовки."""
    x = 0.5
    y = 0.5
    z = 0.0
    visibility = 1.0


@unittest.skipUnless(os.path.exists(MODEL), "модель не скачана — запустите ./scripts/setup.sh")
class TestPoseDetector(unittest.TestCase):
    def setUp(self):
        self.settings = Settings()
        self.settings.model_path = MODEL
        self.detector = PoseDetector(self.settings)

    def tearDown(self):
        self.detector.close()

    def test_detect_blank_frame_no_crash(self):
        rgb = np.zeros((360, 640, 3), dtype=np.uint8)
        result = self.detector.detect(rgb, 500)
        self.assertIsNotNone(result)
        # пустой кадр: поз может не быть, но вызов не должен падать
        self.assertTrue(hasattr(result, "pose_landmarks"))


class TestDrawPose(unittest.TestCase):
    def test_draw_no_crash(self):
        frame = np.zeros((360, 640, 3), dtype=np.uint8)
        landmarks = [_FakeLM() for _ in range(33)]
        draw_pose(frame, landmarks, 640, 360, show_points=True)
        self.assertEqual(frame.shape, (360, 640, 3))
        # после отрисовки хотя бы один пиксель изменился
        self.assertTrue((frame > 0).any())

    def test_connections_valid_indices(self):
        for a, b in POSE_CONNECTIONS:
            self.assertTrue(0 <= a < 33)
            self.assertTrue(0 <= b < 33)


if __name__ == "__main__":
    unittest.main()
