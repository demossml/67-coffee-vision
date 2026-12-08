"""Тесты VideoProcessor: кадр обрабатывается, latest_jpeg появляется."""
from __future__ import annotations

import time
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import numpy as np
import pytest


class FakeCamera:
    def __init__(self, url: str):
        self.url = url
        self._open = False
        self._n = 0

    def open(self) -> bool:
        self._open = True
        return True

    def read(self):
        self._n += 1
        # BGR кадр 100x100
        frame = np.zeros((100, 100, 3), dtype=np.uint8)
        frame[:] = (40, 40, 40)
        return True, frame

    def release(self) -> None:
        self._open = False

    @property
    def is_open(self) -> bool:
        return self._open


class FakeResult:
    pose_landmarks = []


class FakeDetector:
    def __init__(self, settings):
        pass

    def detect(self, rgb, interval_ms: int):
        return FakeResult()

    def close(self) -> None:
        pass


@pytest.fixture
def settings(tmp_path):
    return SimpleNamespace(
        camera_urls={1: "rtsp://fake/camera1", 2: "rtsp://fake/camera2"},
        analysis_fps=10.0,
        process_width=64,
        process_height=36,
        stream_jpeg_quality=80,
        stream_max_fps=15.0,
        pose_overlay=True,
        show_points=True,
        save_landmarks=False,
        landmarks_file=str(tmp_path / "poses.jsonl"),
        model_path="models/pose_landmarker_lite.task",
        num_poses=2,
        min_pose_detection_confidence=0.5,
        min_pose_presence_confidence=0.5,
        min_tracking_confidence=0.5,
    )


def test_process_loop_produces_jpeg(settings):
    """Критический регресс: блок обработки должен быть внутри while."""
    with patch("engine.pipeline.runner.Camera", FakeCamera), patch(
        "engine.pipeline.runner.PoseDetector", FakeDetector
    ), patch("engine.pipeline.runner.draw_pose", lambda *a, **k: None), patch(
        "engine.pipeline.runner.memory_mb", lambda: 10.0
    ), patch("engine.pipeline.runner.cpu_load", lambda: 0.1):
        from engine.pipeline.runner import VideoProcessor

        proc = VideoProcessor(settings)
        proc.start(camera_id=1)
        # ждём несколько кадров
        deadline = time.time() + 3.0
        while time.time() < deadline and proc.latest_jpeg is None:
            time.sleep(0.05)
        jpeg = proc.get_jpeg()
        proc.stop()
        assert jpeg is not None, "latest_jpeg должен появиться после обработки кадра"
        assert jpeg[:2] == b"\xff\xd8", "должен быть JPEG"
        assert proc.camera_status in ("connected", "stopped", "stream dropped, reconnecting")


def test_status_shape(settings):
    with patch("engine.pipeline.runner.Camera", FakeCamera), patch(
        "engine.pipeline.runner.PoseDetector", FakeDetector
    ):
        from engine.pipeline.runner import VideoProcessor

        proc = VideoProcessor(settings)
        st = proc.get_status()
        for key in ("camera_id", "camera_status", "running", "people", "src_fps", "proc_fps"):
            assert key in st


def test_analysis_threshold_avoids_half_rate(settings):
    """Порог троттлинга не должен резать частоту вдвое у границы target FPS."""
    with patch("engine.pipeline.runner.PoseDetector", FakeDetector):
        from engine.pipeline.runner import VideoProcessor

        proc = VideoProcessor(settings)

        settings.analysis_fps = 10.0
        proc.src_fps = 14.0
        # 1/14 ≈ 0.071 с между кадрами; порог должен быть ниже, чтобы
        # обрабатывался каждый кадр, а не каждый второй.
        assert proc._analysis_threshold() < 1.0 / 14.0

        settings.analysis_fps = 2.0
        assert proc._analysis_threshold() > 0.4

        settings.analysis_fps = 10.0
        proc.src_fps = 0.0
        assert proc._analysis_threshold() == 0.1
