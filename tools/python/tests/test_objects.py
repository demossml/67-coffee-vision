import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from objects import normalize_detections


class Box:
    def __init__(self, x, y, width, height):
        self.origin_x = x
        self.origin_y = y
        self.width = width
        self.height = height


class Category:
    def __init__(self, name, score):
        self.category_name = name
        self.score = score


class Detection:
    def __init__(self, box, name, score):
        self.bounding_box = box
        self.categories = [Category(name, score)]


def test_normalize_detections_to_fractions():
    items = normalize_detections([Detection(Box(64, 36, 128, 72), "cup", 0.8)], 640, 360)
    assert items == [{"label": "cup", "score": 0.8, "bbox": [0.1, 0.1, 0.2, 0.2]}]


def test_normalize_skips_empty_categories():
    assert normalize_detections([Detection(Box(0, 0, 10, 10), "", 0.0)], 640, 360)[0]["label"] == "object"
    assert normalize_detections([], 640, 360) == []
    assert normalize_detections([Detection(Box(0, 0, 10, 10), "cup", 0.9)], 0, 360) == []
