"""Протокол воркера: команды из stdin и кадры в stdout (без MediaPipe)."""
from __future__ import annotations

import json
import os
import struct
import threading


def env_num(name: str, default, cast=float):
    raw = os.environ.get(name)
    if raw is None:
        return default
    try:
        return cast(raw)
    except (TypeError, ValueError):
        return default


def encode_frame(jpeg: bytes, header: dict | None = None) -> bytes:
    """Кадр: [длина всего][длина JSON-заголовка][JSON][JPEG].

    Без заголовка — старый формат [длина][JPEG].
    """
    if header is None:
        return struct.pack(">I", len(jpeg)) + jpeg
    header_bytes = json.dumps(header, ensure_ascii=False, separators=(",", ":")).encode()
    total = 4 + len(header_bytes) + len(jpeg)
    return struct.pack(">I", total) + struct.pack(">I", len(header_bytes)) + header_bytes + jpeg


def encode_frame_v2(clean: bytes, header: dict, burned: bytes | None = None) -> bytes:
    """[total][hdrLen][JSON][clean JPEG][burned JPEG?] — v2, v1 остаётся рядом."""
    h = dict(header)
    h["v"] = 2
    h.setdefault("sizes", {})
    h["sizes"]["clean"] = len(clean)
    if burned is not None:
        h["sizes"]["burned"] = len(burned)
    header_bytes = json.dumps(h, ensure_ascii=False, separators=(",", ":")).encode()
    total = 4 + len(header_bytes) + len(clean) + (len(burned) if burned is not None else 0)
    out = struct.pack(">I", total) + struct.pack(">I", len(header_bytes)) + header_bytes + clean
    if burned is not None:
        out += burned
    return out


def decode_frame_v2(payload: bytes):
    """Возвращает (header, clean, burned); None-заголовок — это v1-кадр."""
    if len(payload) < 5 or payload[4] != 0x7b:
        return None, payload, None
    header_len = struct.unpack(">I", payload[:4])[0]
    if header_len <= 0 or header_len > len(payload) - 4:
        return None, payload, None
    try:
        header = json.loads(payload[4:4 + header_len].decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None, payload, None
    clean_len = int(header.get("sizes", {}).get("clean", len(payload) - 4 - header_len))
    clean = payload[4 + header_len:4 + header_len + clean_len]
    rest = payload[4 + header_len + clean_len:]
    return header, clean, (rest if rest else None)


def decode_frame(payload: bytes):
    """Обратный разбор: (header | None, jpeg)."""
    if len(payload) < 4:
        return None, b""
    header_len = struct.unpack(">I", payload[:4])[0]
    if header_len > len(payload) - 4 or not payload[4:5] == b"{":
        return None, payload
    try:
        header = json.loads(payload[4:4 + header_len].decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None, payload
    return header, payload[4 + header_len:]


class Commands:
    """Настройки, которые можно менять из TypeScript на лету."""

    KEYS = (
        "analysis_fps",
        "process_width",
        "process_height",
        "jpeg_quality",
        "pose_overlay",
        "show_points",
        "hand_overlay",
        "camera_id",
        "zones",
    )

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._values = {
            "analysis_fps": env_num("ANALYSIS_FPS", 8.0),
            "process_width": env_num("PROCESS_WIDTH", 640, int),
            "process_height": env_num("PROCESS_HEIGHT", 360, int),
            "jpeg_quality": env_num("JPEG_QUALITY", 85, int),
            "pose_overlay": os.environ.get("POSE_OVERLAY", "1") != "0",
            "show_points": os.environ.get("SHOW_POINTS", "1") != "0",
            "hand_overlay": os.environ.get("HAND_OVERLAY", "1") != "0",
            "camera_id": env_num("CAMERA_ID", 1, int),
            "zones": [],
        }
        self.stop = False

    def get(self, key: str):
        with self._lock:
            return self._values.get(key)

    def snapshot(self) -> dict:
        with self._lock:
            return dict(self._values)

    def apply(self, message: dict) -> None:
        with self._lock:
            if message.get("stop"):
                self.stop = True
            for key in self.KEYS:
                if key in message:
                    self._values[key] = message[key]

    def stopped(self) -> bool:
        with self._lock:
            return self.stop


def read_stdin(commands: Commands, stream=None) -> None:
    import sys

    for line in stream or sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            message = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(message, dict):
            commands.apply(message)


def point_in_polygon(x: float, y: float, polygon) -> bool:
    """Точка внутри полигона (ray casting), координаты нормализованы 0..1."""
    points = [(float(p[0]), float(p[1])) for p in polygon or [] if len(p) >= 2]
    if len(points) < 3:
        return False
    inside = False
    j = len(points) - 1
    for i, (xi, yi) in enumerate(points):
        xj, yj = points[j]
        if (yi > y) != (yj > y):
            x_cross = (xj - xi) * (y - yi) / (yj - yi) + xi
            if x < x_cross:
                inside = not inside
        j = i
    return inside


def person_anchor(landmarks, min_visibility: float = 0.3):
    """Центр таза человека; None, если видимость недостаточна."""
    points = [
        landmarks[i]
        for i in (23, 24)
        if i < len(landmarks) and getattr(landmarks[i], "visibility", 0.0) >= min_visibility
    ]
    if not points:
        return None
    return (
        sum(p.x for p in points) / len(points),
        sum(p.y for p in points) / len(points),
    )


def zones_present(landmarks_list, zones, min_visibility: float = 0.3):
    """ID зон, в которых находится хотя бы один человек."""
    present = []
    for landmarks in landmarks_list or []:
        anchor = person_anchor(landmarks, min_visibility)
        if anchor is None:
            continue
        for zone in zones or []:
            zone_id = zone.get("id")
            if zone_id in present:
                continue
            if point_in_polygon(anchor[0], anchor[1], zone.get("polygon")):
                present.append(zone_id)
    return present
