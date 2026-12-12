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

echo "=== Object Detector ==="
if [ -f models/efficientdet_lite0.tflite ]; then
  echo "OK ($(wc -c < models/efficientdet_lite0.tflite | tr -d ' ') байт)"
else
  echo "MISSING — запустите ./scripts/setup.sh"
fi

echo "=== Audio / ASR (optional) ==="
.venv/bin/python -c "import sounddevice" 2>/dev/null && echo "sounddevice OK" || echo "MISSING sounddevice (pip install -r tools/python/requirements.txt)"
.venv/bin/python -c "import faster_whisper" 2>/dev/null && echo "faster-whisper OK" || echo "MISSING faster-whisper (AUDIO_TRANSCRIBE будет падать)"

echo "=== Node / npm ==="
node --version
npm --version

echo "=== ffprobe ==="
command -v ffprobe >/dev/null 2>&1 && ffprobe -version | head -1 || echo "MISSING (импорт видео недоступен)"

echo "=== Сборка (turbo) ==="
npm run build >/dev/null && echo "OK" || { echo "FAILED"; exit 1; }
