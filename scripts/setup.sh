#!/bin/bash
# Установка с нуля: venv + зависимости + модель. Идемпотентно.
set -e
cd "$(dirname "$0")/.."

PYTHON=${PYTHON:-python3.11}

echo "[1/3] Виртуальное окружение (.venv)"
if [ ! -d .venv ]; then
  "$PYTHON" -m venv .venv
fi
.venv/bin/pip install --quiet --upgrade pip

echo "[2/3] Зависимости"
.venv/bin/pip install --quiet -r requirements.txt

echo "[3/3] Модель Pose Landmarker Lite"
mkdir -p models
if [ ! -f models/pose_landmarker_lite.task ]; then
  curl -sL -o models/pose_landmarker_lite.task \
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task"
  echo "  модель скачана: $(stat -f%z models/pose_landmarker_lite.task) байт"
else
  echo "  модель уже есть: $(stat -f%z models/pose_landmarker_lite.task) байт"
fi

echo "Готово. Запуск: ./scripts/run.sh"
