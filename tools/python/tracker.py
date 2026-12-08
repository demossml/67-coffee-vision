"""Простой IoU-трекер: стабильные ID, удержание при кратком перекрытии."""
from __future__ import annotations

from dataclasses import dataclass, field


def bbox_iou(a, b) -> float:
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    iw, ih = max(0.0, ix2 - ix1), max(0.0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0:
        return 0.0
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter
    return inter / union if union > 0 else 0.0


def center_distance(a, b) -> float:
    return (((a[0] + a[2]) - (b[0] + b[2])) / 2) ** 2 + (((a[1] + a[3]) - (b[1] + b[3])) / 2) ** 2


@dataclass
class Track:
    key: str
    bbox: tuple
    last_ts: int
    hits: int = 1
    missed: int = 0
    confirmed: bool = False

    def as_dict(self) -> dict:
        return {
            "id": self.key,
            "bbox": [round(v, 4) for v in self.bbox],
            "confirmed": self.confirmed,
        }


@dataclass
class IouTracker:
    iou_threshold: float = 0.3
    max_age_ms: int = 1500
    min_hits: int = 2
    smooth: float = 0.6
    _tracks: list[Track] = field(default_factory=list)
    _next_id: int = 1

    def update(self, boxes, ts_ms: int) -> list[Track]:
        boxes = [tuple(map(float, b)) for b in boxes]
        alive = []
        for track in self._tracks:
            if ts_ms - track.last_ts <= self.max_age_ms:
                alive.append(track)
        self._tracks = alive

        pairs = []
        for ti, track in enumerate(self._tracks):
            for bi, box in enumerate(boxes):
                iou = bbox_iou(track.bbox, box)
                dist = center_distance(track.bbox, box)
                if iou >= self.iou_threshold or (iou > 0 and dist < 0.01):
                    pairs.append((iou, -dist, ti, bi))
        pairs.sort(reverse=True)

        used_tracks, used_boxes = set(), set()
        for _, _, ti, bi in pairs:
            if ti in used_tracks or bi in used_boxes:
                continue
            used_tracks.add(ti)
            used_boxes.add(bi)
            track = self._tracks[ti]
            prev = track.bbox
            track.bbox = tuple(
                round(self.smooth * box + (1 - self.smooth) * old, 4)
                for box, old in zip(boxes[bi], prev)
            )
            track.last_ts = ts_ms
            track.hits += 1
            track.missed = 0
            track.confirmed = track.confirmed or track.hits >= self.min_hits

        for bi, box in enumerate(boxes):
            if bi in used_boxes:
                continue
            track = Track(key=f"t{self._next_id}", bbox=box, last_ts=ts_ms)
            self._next_id += 1
            self._tracks.append(track)

        for track in self._tracks:
            if track.last_ts != ts_ms:
                track.missed += 1

        return [t for t in self._tracks if t.last_ts == ts_ms]
