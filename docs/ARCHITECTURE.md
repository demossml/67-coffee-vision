# Архитектура

## Обзор

```
Xiaomi camera ──(P2P/TUTK)──> go2rtc ──(RTSP 127.0.0.1:8554)──> OpenCV ──> MediaPipe Pose ──> FastAPI ──> браузер (MJPEG)
```

Всё работает локально на MacBook. Видео не покидает машину.

## Компоненты

| Компонент | Назначение | Файл |
|---|---|---|
| go2rtc | P2P-сессия с камерами, RTSP-выход (внешний процесс) | `~/xiaomi-camera-test/go2rtc/` |
| config | Настройки (env-переменные) | `app/config.py` |
| camera | RTSP-захват через OpenCV | `app/camera.py` |
| pose_detector | MediaPipe Pose Landmarker + отрисовка скелета | `app/pose_detector.py` |
| video_processor | Фоновый цикл: кадры → поза → JPEG → метрики | `app/video_processor.py` |
| telemetry | Память/CPU без внешних зависимостей | `app/telemetry.py` |
| web | FastAPI-маршруты + HTML-страница | `app/web.py` |
| main | Точка входа, uvicorn на 127.0.0.1 | `app/main.py` |

## Поток данных

1. `VideoProcessor` в отдельном потоке читает кадры из RTSP (640×360 после resize).
2. Кадр прогоняется через `PoseDetector.detect()` (троттлинг до `analysis_fps`, по умолчанию 2 FPS).
3. Результат: скелет рисуется поверх кадра, кадр кодируется в JPEG.
4. JPEG кладётся в `latest_jpeg` под блокировкой.
5. `/stream` отдаёт `latest_jpeg` как MJPEG (`multipart/x-mixed-replace`).
6. `/api/status` отдаёт метрики (люди, FPS, инференс, память, load).
7. Координаты поз (если включено) дописываются в JSONL.

## Параметры (по умолчанию)

- Обработка: 640×360, 2 FPS, до 2 человек, confidence 0.5.
- Веб: `127.0.0.1:8000`.
- Хранение: JSONL `data/landmarks/poses.jsonl` (включается/отключается через `SAVE_LANDMARKS`).

## Ключевые решения

- **MJPEG, а не WebRTC** — проще и надёжнее для одного локального наблюдателя.
- **VIDEO-режим MediaPipe** (без callback) — проще управлять частотой.
- **Один фоновый поток** — один RTSP-источник, без лишних подключений к камере.
- **Токены/авторизация не нужны в UI** — RTSP идёт с localhost go2rtc.
