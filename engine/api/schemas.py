"""Pydantic-схемы API v1."""
from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, Field

from engine.config import (
    ANALYSIS_FPS_RANGE,
    PROCESS_HEIGHT_RANGE,
    PROCESS_WIDTH_RANGE,
    STREAM_JPEG_QUALITY_RANGE,
    STREAM_MAX_FPS_RANGE,
)


class ErrorBody(BaseModel):
    code: str
    message: str
    details: Optional[Any] = None


class ErrorResponse(BaseModel):
    error: ErrorBody


class HealthResponse(BaseModel):
    status: str = "ok"
    version: str = "0.3.0"
    product: str = "6.7 COFFEE VISION STUDIO"


class SystemResponse(BaseModel):
    camera_status: str
    model_status: str
    running: bool
    people: int
    src_fps: float
    proc_fps: float
    inference_ms: float
    memory_mb: float
    load: float
    host: str
    port: int
    pose_overlay: bool
    show_points: bool
    error: Optional[str] = None


class SourceOut(BaseModel):
    id: int
    name: str
    kind: str = "rtsp"
    enabled: bool = True
    status: str
    uri_ref: str  # имя из конфигурации, не секрет


class ClassOut(BaseModel):
    id: str
    key: str
    name_ru: str
    color: str
    parent_id: Optional[str] = None
    sort: int = 0
    archived: bool = False


class SettingsPatch(BaseModel):
    """Изменяемые из Studio параметры. None — не менять."""

    pose_overlay: Optional[bool] = None
    show_points: Optional[bool] = None
    analysis_fps: Optional[float] = Field(
        default=None, ge=ANALYSIS_FPS_RANGE[0], le=ANALYSIS_FPS_RANGE[1]
    )
    stream_jpeg_quality: Optional[int] = Field(
        default=None,
        ge=STREAM_JPEG_QUALITY_RANGE[0],
        le=STREAM_JPEG_QUALITY_RANGE[1],
    )
    process_width: Optional[int] = Field(
        default=None, ge=PROCESS_WIDTH_RANGE[0], le=PROCESS_WIDTH_RANGE[1]
    )
    process_height: Optional[int] = Field(
        default=None, ge=PROCESS_HEIGHT_RANGE[0], le=PROCESS_HEIGHT_RANGE[1]
    )
    stream_max_fps: Optional[float] = Field(
        default=None, ge=STREAM_MAX_FPS_RANGE[0], le=STREAM_MAX_FPS_RANGE[1]
    )


class StartBody(BaseModel):
    camera_id: Optional[int] = None


# Стартовый набор классов действий (стабильные английские key)
DEFAULT_CLASSES: list[dict] = [
    {"id": "cls_grinder", "key": "grinder", "name_ru": "Работа с кофемолкой", "color": "#002FA7", "sort": 10},
    {"id": "cls_espresso", "key": "espresso_machine", "name_ru": "Работа с кофемашиной", "color": "#001F6B", "sort": 20},
    {"id": "cls_dosing", "key": "dosing", "name_ru": "Дозирование кофе", "color": "#3D5AFE", "sort": 30},
    {"id": "cls_tamping", "key": "tamping", "name_ru": "Темперовка", "color": "#536DFE", "sort": 40},
    {"id": "cls_milk", "key": "milk_steaming", "name_ru": "Работа с молоком", "color": "#7C9CFF", "sort": 50},
    {"id": "cls_cup", "key": "cup_handling", "name_ru": "Работа с чашкой", "color": "#90A4AE", "sort": 60},
    {"id": "cls_prep", "key": "drink_preparation", "name_ru": "Приготовление напитка", "color": "#00897B", "sort": 70},
    {"id": "cls_handover", "key": "drink_handover", "name_ru": "Выдача заказа", "color": "#43A047", "sort": 80},
    {"id": "cls_clean", "key": "cleaning", "name_ru": "Уборка", "color": "#FB8C00", "sort": 90},
    {"id": "cls_move", "key": "movement", "name_ru": "Перемещение", "color": "#8D6E63", "sort": 100},
    {"id": "cls_idle", "key": "idle", "name_ru": "Простой", "color": "#BDBDBD", "sort": 110},
    {"id": "cls_other", "key": "other", "name_ru": "Другое", "color": "#78909C", "sort": 120},
]
