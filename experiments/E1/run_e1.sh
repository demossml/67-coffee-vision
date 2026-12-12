#!/bin/bash
# E1: baseline офлайн-пайплайна (analyze_video.py). Запускать на целевом Mac (arm64) после ./scripts/setup.sh.
# Читает/пишет только во временную папку; data/studio.db не трогает.
# Использование: experiments/E1/run_e1.sh [input.mp4]   (без аргумента — синтетика testsrc2: людей нет, это нижняя граница)
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT="$(mktemp -d)"; IN="${1:-$OUT/synthetic_10min.mp4}"
[ -f "$IN" ] || ffmpeg -loglevel error -y -f lavfi -i "testsrc2=size=1280x720:rate=25,format=yuv420p" -t 600 -c:v libx264 -g 50 "$IN"
PY="${PYTHON_BIN:-.venv/bin/python}"
if [[ "$(uname)" == "Darwin" ]]; then TIME=(/usr/bin/time -l); else TIME=(/usr/bin/time -v); fi
{
  echo "== host"; uname -a; "$PY" -c "import mediapipe,cv2;print('mediapipe',mediapipe.__version__,'cv2',cv2.__version__)"
  echo "== input"; ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate:format=duration -of default=nw=1 "$IN"
  for FPS in 5 8 15; do
    echo "== run fps=$FPS 640x360"
    START=$(date +%s.%N)
    "${TIME[@]}" "$PY" tools/python/analyze_video.py --input "$IN" --output "$OUT/poses_$FPS.jsonl" --fps $FPS --width 640 --height 360 2>"$OUT/time_$FPS.txt" | tail -1
    END=$(date +%s.%N)
    FRAMES=$(wc -l < "$OUT/poses_$FPS.jsonl")
    echo "wall_s=$(echo "$END - $START" | bc) frames=$FRAMES"
    grep -E "Maximum resident|maximum resident" "$OUT/time_$FPS.txt" || true
  done
} | tee "$OUT/e1_report.txt"
echo "Отчёт: $OUT/e1_report.txt"
