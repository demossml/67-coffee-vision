"""Baseline-классификатор действий по последовательностям поз (NumPy + опционально sklearn)."""
from __future__ import annotations

import json
from collections import Counter
from pathlib import Path
from typing import Any, Optional


def _load_pose_window(poses_path: Path, start_ms: int, end_ms: int) -> list[list[float]]:
    if not poses_path.is_file():
        return []
    vectors: list[list[float]] = []
    with open(poses_path, encoding="utf-8") as f:
        for line in f:
            if not line.strip():
                continue
            rec = json.loads(line)
            t = rec.get("t_ms", 0)
            if t < start_ms or t > end_ms:
                continue
            poses = rec.get("poses") or []
            if not poses:
                continue
            flat: list[float] = []
            for p in poses[0][:33]:
                flat.extend([float(p.get("x", 0)), float(p.get("y", 0)), float(p.get("z", 0))])
            while len(flat) < 99:
                flat.append(0.0)
            vectors.append(flat[:99])
    return vectors


def mean_vector(vectors: list[list[float]]) -> Optional[list[float]]:
    if not vectors:
        return None
    n = len(vectors[0])
    acc = [0.0] * n
    for v in vectors:
        for i, x in enumerate(v):
            acc[i] += x
    return [x / len(vectors) for x in acc]


def build_xy_from_dataset(items: list[dict], meta: Any, blob: Any) -> tuple[list[list[float]], list[str], dict[str, int]]:
    X: list[list[float]] = []
    y: list[str] = []
    skipped = 0
    for it in items:
        ann = meta.get_annotation(it["annotation_id"])
        if not ann:
            skipped += 1
            continue
        video = meta.get_video(ann["video_id"])
        if not video:
            skipped += 1
            continue
        poses_key = f"poses/{video['id']}.jsonl"
        poses_path = blob.path(poses_key)
        vecs = _load_pose_window(poses_path, ann["start_ms"], ann["end_ms"])
        mv = mean_vector(vecs)
        if mv is None:
            skipped += 1
            continue
        cls = meta._one("SELECT key FROM action_classes WHERE id=?", (ann["class_id"],))
        label = cls["key"] if cls else ann["class_id"]
        X.append(mv)
        y.append(label)
    return X, y, {"samples": len(X), "skipped": skipped, "labels": dict(Counter(y))}


def train_baseline(
    X_train: list[list[float]],
    y_train: list[str],
    X_val: list[list[float]],
    y_val: list[str],
) -> dict[str, Any]:
    try:
        import numpy as np
        from sklearn.linear_model import LogisticRegression
        from sklearn.metrics import accuracy_score, classification_report
        from sklearn.preprocessing import LabelEncoder
    except ImportError:
        return {
            "ok": False,
            "error": "scikit-learn не установлен. pip install scikit-learn && перезапустите setup.",
            "n_train": len(X_train),
            "n_val": len(X_val),
        }

    if len(X_train) < 2 or len(set(y_train)) < 2:
        return {
            "ok": False,
            "error": "Недостаточно данных: нужно ≥2 примера и ≥2 класса",
            "n_train": len(X_train),
            "label_counts": dict(Counter(y_train)),
        }

    le = LabelEncoder()
    yt = le.fit_transform(y_train)
    Xtr = np.array(X_train, dtype=np.float32)
    clf = LogisticRegression(max_iter=500)
    clf.fit(Xtr, yt)

    metrics: dict[str, Any] = {
        "ok": True,
        "algorithm": "LogisticRegression",
        "classes": list(le.classes_),
        "n_train": len(X_train),
        "n_val": len(X_val),
    }
    if X_val and y_val:
        Xv = np.array(X_val, dtype=np.float32)
        mask = [lab in set(le.classes_) for lab in y_val]
        if any(mask):
            idxs = [i for i, m in enumerate(mask) if m]
            Xv2 = Xv[idxs]
            yv2 = [y_val[i] for i in idxs]
            pred = le.inverse_transform(clf.predict(Xv2))
            metrics["val_accuracy"] = float(accuracy_score(yv2, pred))
            metrics["report"] = classification_report(yv2, pred, output_dict=True, zero_division=0)
        else:
            metrics["val_accuracy"] = None
            metrics["note"] = "Валидация: метки не пересекаются с train"
    else:
        metrics["val_accuracy"] = None
        metrics["note"] = "Нет validation split"

    metrics["model_blob"] = {
        "algorithm": "LogisticRegression",
        "classes": list(le.classes_),
        "coef": clf.coef_.tolist(),
        "intercept": clf.intercept_.tolist(),
    }
    return metrics
