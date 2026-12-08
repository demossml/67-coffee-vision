#!/bin/bash
# Проверка готовности: Python, модель, Node, Turbo-сборка, ffprobe.
cd "$(dirname "$0")/.."

echo "=== Python (tools) ==="
if [ -x .venv/bin/python ]; then
  .venv/bin/python --version
else
  echo "MISSING (.venv)"; exit 1
fi

echo "=== Модель ==="
if [ -f models/pose_landmarker_lite.task ]; then
  echo "OK ($(wc -c < models/pose_landmarker_lite.task | tr -d ' ') байт)"
else
  echo "MISSING — запустите ./scripts/setup.sh"
fi

echo "=== Node / npm ==="
node --version
npm --version

echo "=== ffprobe ==="
command -v ffprobe >/dev/null 2>&1 && ffprobe -version | head -1 || echo "MISSING (импорт видео недоступен)"

echo "=== Сборка (turbo) ==="
npm run build >/dev/null && echo "OK" || { echo "FAILED"; exit 1; }
