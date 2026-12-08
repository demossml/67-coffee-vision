"""Настройки приложения. Перекрываются переменными окружения (см. .env.example)."""
import os


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except (TypeError, ValueError):
        return default


def _env_float(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, default))
    except (TypeError, ValueError):
        return default


def _env_bool(name: str, default: bool) -> bool:
    v = os.environ.get(name)
    if v is None:
        return default
    return v.lower() in ("1", "true", "yes", "on")


class Settings:
    """Конфигурация: камеры, модель, параметры обработки, веб-сервер, хранение."""

    def __init__(self) -> None:
        # Камеры (go2rtc RTSP-выход, не трогаем сам go2rtc)
        self.camera_urls = {
            1: os.environ.get("CAMERA1_URL", "rtsp://127.0.0.1:8554/camera1"),
            2: os.environ.get("CAMERA2_URL", "rtsp://127.0.0.1:8554/camera2"),
        }

        # Модель
        self.model_path = os.environ.get("MODEL_PATH", "models/pose_landmarker_lite.task")
        self.num_poses = _env_int("NUM_POSES", 2)
        self.min_pose_detection_confidence = _env_float("MIN_POSE_DETECTION_CONFIDENCE", 0.5)
        self.min_pose_presence_confidence = _env_float("MIN_POSE_PRESENCE_CONFIDENCE", 0.5)
        self.min_tracking_confidence = _env_float("MIN_TRACKING_CONFIDENCE", 0.5)

        # Обработка
        self.process_width = _env_int("PROCESS_WIDTH", 640)
        self.process_height = _env_int("PROCESS_HEIGHT", 360)
        self.analysis_fps = _env_float("ANALYSIS_FPS", 2.0)

        # Веб-сервер (только localhost)
        self.host = os.environ.get("HOST", "127.0.0.1")
        self.port = _env_int("PORT", 8000)

        # Хранение экспериментальных координат (JSONL, только локально)
        self.save_landmarks = _env_bool("SAVE_LANDMARKS", True)
        self.landmarks_file = os.environ.get(
            "LANDMARKS_FILE", "data/landmarks/poses.jsonl"
        )

        # UI
        self.pose_overlay = True
        self.show_points = True
