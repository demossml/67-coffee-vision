"""Тесты runtime-настроек: валидация, персистентность, значения по умолчанию."""
import tempfile
import unittest

from pydantic import ValidationError

from engine.api.schemas import SettingsPatch
from engine.config import Settings, apply_persisted_settings, valid_aspect
from engine.storage.sqlite_meta import MetaStore


class TestDefaults(unittest.TestCase):
    def test_video_defaults(self):
        s = Settings()
        self.assertEqual(s.analysis_fps, 8.0)
        self.assertEqual(s.stream_jpeg_quality, 85)
        self.assertEqual((s.process_width, s.process_height), (640, 360))


class TestValidation(unittest.TestCase):
    def test_rejects_out_of_range(self):
        for kwargs in (
            {"analysis_fps": 100},
            {"analysis_fps": 0.1},
            {"stream_jpeg_quality": 10},
            {"stream_jpeg_quality": 100},
            {"process_width": 100},
            {"process_height": 2000},
            {"stream_max_fps": 60},
        ):
            with self.subTest(**kwargs):
                with self.assertRaises(ValidationError):
                    SettingsPatch(**kwargs)

    def test_accepts_valid_patch(self):
        patch = SettingsPatch(
            analysis_fps=10,
            stream_jpeg_quality=85,
            process_width=960,
            process_height=540,
        )
        self.assertEqual(patch.analysis_fps, 10.0)
        self.assertEqual(patch.process_width, 960)

    def test_aspect_ratio(self):
        self.assertTrue(valid_aspect(640, 360))
        self.assertTrue(valid_aspect(960, 540))
        self.assertTrue(valid_aspect(320, 240))
        self.assertFalse(valid_aspect(1280, 360))
        self.assertFalse(valid_aspect(320, 720))
        self.assertFalse(valid_aspect(0, 360))


class TestPersistence(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.meta = MetaStore(f"{self._tmp.name}/studio.db")
        self.addCleanup(self.meta.close)

    def test_roundtrip(self):
        self.meta.set_settings({"analysis_fps": "10.0", "stream_jpeg_quality": "85"})
        self.assertEqual(
            self.meta.get_settings(),
            {"analysis_fps": "10.0", "stream_jpeg_quality": "85"},
        )
        self.meta.set_settings({"analysis_fps": "12.0"})
        self.assertEqual(self.meta.get_settings()["analysis_fps"], "12.0")
        self.assertEqual(self.meta.get_settings()["stream_jpeg_quality"], "85")

    def test_apply_after_restart(self):
        self.meta.set_settings(
            {"analysis_fps": "10", "process_width": "960", "process_height": "540"}
        )
        s = Settings()
        apply_persisted_settings(s, self.meta.get_settings())
        self.assertEqual(s.analysis_fps, 10.0)
        self.assertEqual((s.process_width, s.process_height), (960, 540))

    def test_apply_clamps_and_skips_garbage(self):
        s = Settings()
        apply_persisted_settings(
            s,
            {"analysis_fps": "999", "process_width": "bad", "unknown": "1"},
        )
        self.assertEqual(s.analysis_fps, 15.0)
        self.assertEqual(s.process_width, 640)


if __name__ == "__main__":
    unittest.main()
