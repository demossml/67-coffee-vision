#!/bin/bash
# Установка: venv + Python deps + модель. Кроссплатформенный.
set -e
cd "$(dirname "$0")/.."

PYTHON=${PYTHON:-python3.11}
if ! command -v "$PYTHON" >/dev/null 2>&1; then
  PYTHON=python3
fi

echo "[1/4] Виртуальное окружение (.venv)"
if [ ! -d .venv ]; then
  "$PYTHON" -m venv .venv
fi
.venv/bin/pip install --quiet --upgrade pip

echo "[2/4] Python-зависимости"
.venv/bin/pip install --quiet -r requirements.txt
.venv/bin/pip install --quiet pytest 2>/dev/null || true

echo "[3/4] Модель Pose Landmarker Lite"
mkdir -p models
if [ ! -f models/pose_landmarker_lite.task ]; then
  curl -sL -o models/pose_landmarker_lite.task \
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task"
fi
# кроссплатформенный размер
if command -v stat >/dev/null 2>&1; then
  if stat -c%s models/pose_landmarker_lite.task >/dev/null 2>&1; then
    SZ=$(stat -c%s models/pose_landmarker_lite.task)
  else
    SZ=$(stat -f%z models/pose_landmarker_lite.task)
  fi
  echo "  модель: ${SZ} байт"
fi

echo "[4/4] Studio (TypeScript) — npm install (если есть Node)"
if command -v npm >/dev/null 2>&1; then
  (cd studio && npm install --silent)
  echo "  studio deps OK"
else
  echo "  npm не найден — установите Node 20+ для Studio UI"
fi

echo ""
echo "Готово."
echo "  Backend:  ./scripts/run.sh"
echo "  Studio:   cd studio && npm run dev"
echo "  Сборка:   cd studio && npm run build  (затем UI на :8000)"
