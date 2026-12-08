#!/bin/bash
# Проверка готовности: Python, venv, модель, RTSP, импорты, тесты.
cd "$(dirname "$0")/.."

echo "=== Python ==="
if [ -x .venv/bin/python ]; then
  .venv/bin/python --version
else
  echo "MISSING (.venv)"; exit 1
fi

echo "=== Модель ==="
if [ -f models/pose_landmarker_lite.task ]; then
  echo "OK ($(stat -f%z models/pose_landmarker_lite.task) байт)"
else
  echo "MISSING — запустите ./scripts/setup.sh"
fi

echo "=== RTSP-потоки (go2rtc) ==="
for c in camera1 camera2; do
  codec=$(ffprobe -v error -rtsp_transport tcp -i "rtsp://127.0.0.1:8554/$c" \
    -show_entries stream=codec_name -of csv=p=0 2>/dev/null | head -1)
  echo "  $c: ${codec:-НЕДОСТУПЕН}"
done

echo "=== Импорты (mediapipe/opencv/fastapi/numpy) ==="
.venv/bin/python -c "import mediapipe, cv2, fastapi, numpy; print('OK')"

echo "=== Тесты ==="
.venv/bin/python -m unittest discover -s tests -v 2>&1 | tail -20
