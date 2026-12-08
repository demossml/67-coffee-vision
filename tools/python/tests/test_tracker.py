import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from tracker import IouTracker, bbox_iou


def test_iou_overlap():
    assert bbox_iou((0, 0, 1, 1), (0, 0, 1, 1)) == 1.0
    assert bbox_iou((0, 0, 1, 1), (2, 2, 3, 3)) == 0.0


def test_track_id_is_stable_between_frames():
    tracker = IouTracker()
    first = tracker.update([(0.1, 0.1, 0.3, 0.5)], 1000)
    second = tracker.update([(0.11, 0.1, 0.31, 0.5)], 1300)
    assert first[0].key == second[0].key
    assert second[0].confirmed


def test_track_survives_short_occlusion():
    tracker = IouTracker()
    tracker.update([(0.1, 0.1, 0.3, 0.5)], 1000)
    tracker.update([], 1300)
    back = tracker.update([(0.12, 0.11, 0.32, 0.5)], 1800)
    assert len(back) == 1
    assert back[0].key == "t1"


def test_new_track_after_expiry():
    tracker = IouTracker(max_age_ms=500)
    tracker.update([(0.1, 0.1, 0.3, 0.5)], 1000)
    later = tracker.update([(0.1, 0.1, 0.3, 0.5)], 5000)
    assert later[0].key == "t2"
