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


def _parse_bool(value: str) -> bool:
    return value.strip().lower() in ("1", "true", "yes", "on")


# Диапазоны runtime-настроек «Видео и анализ» (Studio → Настройки).
ANALYSIS_FPS_RANGE = (1.0, 15.0)
STREAM_JPEG_QUALITY_RANGE = (40, 95)
PROCESS_WIDTH_RANGE = (320, 1280)
PROCESS_HEIGHT_RANGE = (180, 720)
STREAM_MAX_FPS_RANGE = (1.0, 30.0)
# Разумное соотношение сторон: от 4:3 до 21:9.
ASPECT_RANGE = (1.2, 2.4)

SETTING_RANGES = {
    "analysis_fps": ANALYSIS_FPS_RANGE,
    "stream_jpeg_quality": STREAM_JPEG_QUALITY_RANGE,
    "process_width": PROCESS_WIDTH_RANGE,
    "process_height": PROCESS_HEIGHT_RANGE,
    "stream_max_fps": STREAM_MAX_FPS_RANGE,
}

_SETTING_CAST = {
    "analysis_fps": float,
    "stream_jpeg_quality": int,
    "process_width": int,
    "process_height": int,
    "stream_max_fps": float,
    "pose_overlay": _parse_bool,
    "show_points": _parse_bool,
}


def valid_aspect(width: int, height: int) -> bool:
    """Проверяет разумное соотношение сторон кадра обработки."""
    if width <= 0 or height <= 0:
        return False
    return ASPECT_RANGE[0] <= width / height <= ASPECT_RANGE[1]


def apply_persisted_settings(settings: "Settings", stored: dict[str, str]) -> None:
    """Применяет сохранённые настройки (SQLite) к Settings при старте.

    Некорректные значения пропускаются, диапазоны ограничиваются.
    """
    for key, raw in stored.items():
        cast = _SETTING_CAST.get(key)
        if cast is None:
            continue
        try:
            value = cast(raw)
        except (TypeError, ValueError):
            continue
        if key in SETTING_RANGES:
            lo, hi = SETTING_RANGES[key]
            value = min(max(value, lo), hi)
        setattr(settings, key, value)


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

        # Обработка (значения можно менять из Studio → Настройки)
        self.process_width = _env_int("PROCESS_WIDTH", 640)
        self.process_height = _env_int("PROCESS_HEIGHT", 360)
        self.analysis_fps = _env_float("ANALYSIS_FPS", 8.0)

        # MJPEG: качество JPEG и верхняя граница частоты отдачи кадров
        self.stream_jpeg_quality = _env_int("STREAM_JPEG_QUALITY", 85)
        self.stream_max_fps = _env_float("STREAM_MAX_FPS", 15.0)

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
