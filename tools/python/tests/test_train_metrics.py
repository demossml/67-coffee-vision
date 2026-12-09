import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from train_baseline import build_confusion


def test_confusion_perfect():
    result = build_confusion(["a", "b", "a"], ["a", "b", "a"])
    assert result["labels"] == ["a", "b"]
    assert result["matrix"] == [[2, 0], [0, 1]]


def test_confusion_counts_errors():
    result = build_confusion(["a", "a", "b"], ["a", "b", "b"])
    assert result["matrix"] == [[1, 1], [0, 1]]


def test_confusion_uses_union_of_labels():
    result = build_confusion(["a"], ["c"])
    assert result["labels"] == ["a", "c"]
    assert result["matrix"] == [[0, 1], [0, 0]]
