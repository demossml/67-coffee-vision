"""Baseline-классификатор действий (sklearn) — инструмент для TypeScript.

Вход: JSON {X_train, y_train, X_val, y_val} (усреднённые векторы поз).
Выход: JSON {"result": {ok, classes, n_train, n_val, val_accuracy, report, model_blob}}.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter


def emit(payload: dict) -> None:
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def build_confusion(y_true, y_pred):
    """Матрица ошибок без numpy: строки — истина, столбцы — предсказание."""
    labels = sorted(set(y_true) | set(y_pred))
    index = {label: i for i, label in enumerate(labels)}
    matrix = [[0 for _ in labels] for _ in labels]
    for truth, pred in zip(y_true, y_pred):
        matrix[index[truth]][index[pred]] += 1
    return {"labels": labels, "matrix": matrix}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--payload", required=True)
    args = parser.parse_args()

    with open(args.payload, encoding="utf-8") as fh:
        data = json.load(fh)

    X_train = data.get("X_train") or []
    y_train = data.get("y_train") or []
    X_val = data.get("X_val") or []
    y_val = data.get("y_val") or []

    try:
        import numpy as np
        from sklearn.linear_model import LogisticRegression
        from sklearn.metrics import accuracy_score, classification_report
        from sklearn.preprocessing import LabelEncoder
    except ImportError:
        emit({"result": {
            "ok": False,
            "error": "scikit-learn не установлен. Запустите ./scripts/setup.sh",
            "n_train": len(X_train),
            "n_val": len(X_val),
        }})
        return 0

    if len(X_train) < 2 or len(set(y_train)) < 2:
        emit({"result": {
            "ok": False,
            "error": "Недостаточно данных: нужно ≥2 примера и ≥2 класса",
            "n_train": len(X_train),
            "label_counts": dict(Counter(y_train)),
        }})
        return 0

    encoder = LabelEncoder()
    yt = encoder.fit_transform(y_train)
    model = LogisticRegression(max_iter=500)
    model.fit(np.array(X_train, dtype=np.float32), yt)

    metrics = {
        "ok": True,
        "algorithm": "LogisticRegression",
        "classes": list(encoder.classes_),
        "n_train": len(X_train),
        "n_val": len(X_val),
    }
    if X_val and y_val:
        known = set(encoder.classes_)
        mask = [label in known for label in y_val]
        if any(mask):
            Xv = np.array([X_val[i] for i, keep in enumerate(mask) if keep], dtype=np.float32)
            yv = [label for label, keep in zip(y_val, mask) if keep]
            pred = encoder.inverse_transform(model.predict(Xv))
            metrics["val_accuracy"] = float(accuracy_score(yv, pred))
            report = classification_report(yv, pred, output_dict=True, zero_division=0)
            metrics["report"] = report
            metrics["macro_f1"] = float(report["macro avg"]["f1-score"])
            metrics["confusion_matrix"] = build_confusion(yv, list(pred))
        else:
            metrics["val_accuracy"] = None
            metrics["note"] = "Валидация: метки не пересекаются с train"
    else:
        metrics["val_accuracy"] = None
        metrics["note"] = "Нет validation split"

    metrics["model_blob"] = {
        "algorithm": "LogisticRegression",
        "classes": list(encoder.classes_),
        "coef": model.coef_.tolist(),
        "intercept": model.intercept_.tolist(),
    }
    emit({"result": metrics})
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # noqa: BLE001
        emit({"result": {"ok": False, "error": str(exc)}})
        sys.exit(1)
