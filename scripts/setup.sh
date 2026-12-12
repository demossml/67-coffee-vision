#!/bin/bash
# Установка: Python-инструменты (venv) + Node-зависимости (workspaces) + модель.
set -e
cd "$(dirname "$0")/.."

PYTHON=${PYTHON:-python3.11}
if ! command -v "$PYTHON" >/dev/null 2>&1; then
  PYTHON=python3
fi

echo "[1/4] Python-окружение для tools/ (.venv)"
if [ ! -d .venv ]; then
  "$PYTHON" -m venv .venv
fi
.venv/bin/pip install --quiet --upgrade pip
.venv/bin/pip install --quiet -r tools/python/requirements.txt

echo "[2/4] Модель Pose Landmarker Lite"
mkdir -p models
if [ ! -f models/pose_landmarker_lite.task ]; then
  curl -sL -o models/pose_landmarker_lite.task \
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task"
fi
echo "  модель: $(wc -c < models/pose_landmarker_lite.task | tr -d ' ') байт"

if [ ! -f models/hand_landmarker.task ]; then
  echo "=== Hand Landmarker ==="
  curl -sL -o models/hand_landmarker.task \
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
  echo "  модель: $(wc -c < models/hand_landmarker.task | tr -d ' ') байт"
fi

if [ ! -f models/efficientdet_lite0.tflite ]; then
  echo "=== Object Detector ==="
  curl -sL -o models/efficientdet_lite0.tflite \
    "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float32/1/efficientdet_lite0.tflite"
  echo "  модель: $(wc -c < models/efficientdet_lite0.tflite | tr -d ' ') байт"
fi

if [ ! -f models/face_landmarker.task ]; then
  echo "=== Face Landmarker (optional) ==="
  curl -sL -o models/face_landmarker.task \
    "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task" || true
  if [ -f models/face_landmarker.task ]; then
    echo "  модель: $(wc -c < models/face_landmarker.task | tr -d ' ') байт"
  fi
fi

echo "[3/4] Node-зависимости (npm workspaces + Turbo)"
if command -v npm >/dev/null 2>&1; then
  npm install --silent
  echo "  node_modules OK"
else
  echo "  npm не найден — установите Node 20+" >&2
  exit 1
fi

echo "[4/4] Сборка (Turbo: shared → api → web)"
npm run build

echo ""
echo "Готово."
echo "  Запуск: ./scripts/run.sh  → http://127.0.0.1:8000"
echo "  Dev UI: cd apps/web && npm run dev → http://127.0.0.1:5173"
