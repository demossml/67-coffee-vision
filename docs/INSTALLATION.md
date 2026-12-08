# Установка с нуля

## Требования

- macOS (Apple Silicon или Intel), Python 3.11.
- Запущенный go2rtc с RTSP-выходами (см. проект `~/xiaomi-camera-test/`).
- Интернет только для: скачивания модели и пакетов (дальше не требуется).

## Шаги

1. Открыть проект:

```
code ~/67-coffee-vision
```

2. Установить (venv + зависимости + модель):

```
./scripts/setup.sh
```

Скрипт идемпотентен: повторный запуск не ломает окружение.

3. Проверить готовность:

```
./scripts/check.sh
```

Должно вывести: Python, наличие модели, доступность camera1/camera2, импорты, тесты.

4. Запустить:

```
./scripts/run.sh
```

5. Открыть http://127.0.0.1:8000

## Если Python 3.11 нет

Установить (один из способов):
- Homebrew: `brew install python@3.11`
- или использовать любой python3.11 в PATH.

Скрипт `setup.sh` берёт `PYTHON` из переменной окружения:

```
PYTHON=/path/to/python3.11 ./scripts/setup.sh
```

## Если модель не скачалась

Скачать вручную в `models/`:

```
curl -L -o models/pose_landmarker_lite.task \
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task"
```

## Если камера недоступна

Проверить go2rtc отдельно (его проект этим не управляет):

```
ffprobe -rtsp_transport tcp -i rtsp://127.0.0.1:8554/camera1
```
