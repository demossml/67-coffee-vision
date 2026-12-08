import os
import unittest

from app.config import Settings


class TestSettings(unittest.TestCase):
    def test_defaults(self):
        s = Settings()
        self.assertEqual(s.process_width, 640)
        self.assertEqual(s.process_height, 360)
        self.assertEqual(s.analysis_fps, 2.0)
        self.assertEqual(s.host, "127.0.0.1")
        self.assertEqual(s.num_poses, 2)
        self.assertEqual(s.min_pose_detection_confidence, 0.5)
        self.assertEqual(s.min_pose_presence_confidence, 0.5)
        self.assertEqual(s.min_tracking_confidence, 0.5)

    def test_camera_urls(self):
        s = Settings()
        self.assertEqual(s.camera_urls[1], "rtsp://127.0.0.1:8554/camera1")
        self.assertEqual(s.camera_urls[2], "rtsp://127.0.0.1:8554/camera2")

    def test_env_override(self):
        saved_w = os.environ.get("PROCESS_WIDTH")
        saved_fps = os.environ.get("ANALYSIS_FPS")
        try:
            os.environ["PROCESS_WIDTH"] = "320"
            os.environ["ANALYSIS_FPS"] = "1.5"
            s = Settings()
            self.assertEqual(s.process_width, 320)
            self.assertEqual(s.analysis_fps, 1.5)
        finally:
            if saved_w is None:
                os.environ.pop("PROCESS_WIDTH", None)
            else:
                os.environ["PROCESS_WIDTH"] = saved_w
            if saved_fps is None:
                os.environ.pop("ANALYSIS_FPS", None)
            else:
                os.environ["ANALYSIS_FPS"] = saved_fps


if __name__ == "__main__":
    unittest.main()
