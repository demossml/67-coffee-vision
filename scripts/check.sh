#!/bin/bash
set -e
cd "$(dirname "$0")/.."
echo "=== 6.7 COFFEE VISION STUDIO — проверка ==="
ok=0
fail=0

check() {
  if eval "$2"; then
    echo "  OK  $1"
    ok=$((ok+1))
  else
    echo "  FAIL $1"
    fail=$((fail+1))
  fi
}

check "Python venv" "[ -d .venv ]"
check "Модель .task" "[ -f models/pose_landmarker_lite.task ]"
check "engine/main.py" "[ -f engine/main.py ]"
check "studio/package.json" "[ -f studio/package.json ]"
if [ -d .venv ]; then
  check "import engine.config" ".venv/bin/python -c 'from engine.config import Settings; Settings()'"
fi
if command -v node >/dev/null 2>&1; then
  check "Node.js" "node -v"
fi
echo "---"
echo "OK: $ok  FAIL: $fail"
[ "$fail" -eq 0 ]
