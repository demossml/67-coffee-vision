# EdgeVision Studio

**Универсальная локальная платформа компьютерного зрения** на базе **MediaPipe**.

Работает дома, на предприятии, в лаборатории, на складе, в офисе, в мастерской — везде, где есть камеры и потребность понимать, что происходит в кадре.  
Никакой привязки к кофейне, ритейлу или любой другой отрасли. Все классы действий, зоны и правила полностью настраиваются пользователем.

| Слой | Технологии | Каталог |
|------|------------|---------|
| Studio (UI) | TypeScript, React, Vite, Tailwind, shadcn/ui | `apps/web` |
| API | TypeScript, Hono, node:sqlite | `apps/api` |
| Контракты | TypeScript | `packages/shared` |
| CV-инструменты | Python + **MediaPipe Tasks** (Pose / Hand / Face), OpenCV, scikit-learn | `tools/python` |
| Данные | SQLite + файлы | `data/` |

**Без облака.** Всё работает локально. Кадры никуда не уходят.

## Ключевые возможности

- **Полное использование MediaPipe**
  - Pose Landmarker (до 6 человек)
  - Hand Landmarker (до 4 рук)
  - Object Detector (EfficientDet Lite0, `.tflite`)
  - Гибкие пороги detection / presence / tracking
- **Имущество и действия** — каталог объектов, события «взял/перенёс/поставил», эвристики действий (телефон, готовка, обслуживание, простой).
- **Аудио по триггеру** — микрофон → VAD → WAV → локальный ASR → транскрипт и разбор диалога (опционально).
- **Локальный таймлайн** — сегменты, дорожки, рендер MP4 через ffmpeg, SHA-256 и манифест.
- **Удалённый доступ** — через VPN, без публикации порта; см. `docs/REMOTE.md`.
- **Максимум настроек** — FPS анализа, разрешение, JPEG, все confidence MediaPipe, параметры трекера, novelty/uncertainty thresholds, толщина скелета, темы, язык.
- **Объяснения модели** — локальный ассистент и inference-окно возвращают human-readable explanation, факторы уверенности, novelty и suggested class.
- **Активное обучение** — uncertainty + novelty sampling, очередь проверки, переобучение baseline-модели (sklearn) на размеченных данных.
- **Трекинг** — простой IoU-трекер со стабильными ID.
- **Локальный VLM (Cactus Mirage)** — сцена, объекты и OCR по кадру Live (~22 МБ, CPU/NPU, без облака); запуск по кнопке или через API.
- **Зоны** — полигоны / ROI, события входа/выхода.
- **Библиотека, разметка, датасеты, модели, evaluation** — полный цикл.
- **Приватность** — без распознавания личности, без отправки видео наружу.

## Быстрый старт

```bash
./scripts/setup.sh     # venv + npm workspaces + скачивание моделей MediaPipe + turbo build
./scripts/run.sh       # http://127.0.0.1:8000
```

Разработка:

```bash
npm run dev            # API :8000 + Vite :5173 (proxy)
```

Остановка: `./scripts/stop.sh`

Камеры (Live): go2rtc + `CAMERA1_URL` / `CAMERA2_URL` в `.env`.  
Без камер работают библиотека, разметка, датасеты, обучение и API.

## Архитектура

```
apps/
  api/          Hono REST + MJPEG + job queue + запуск Python-инструментов
  web/          React Studio (Dashboard, Live, Events, Library, Annotation,
                Datasets, Models, Training, Evaluation, Analytics,
                Assistant, Cameras, Zones, Active Learning, Settings)
packages/
  shared/       диапазоны настроек, generic classes, FrameMeta, Explanation
tools/
  python/       stream_worker.py (Pose+Hand+Face), analyze_video.py,
                train_baseline.py, pose.py, tracker.py, protocol.py
data/           studio.db, videos, poses, models, exports
models/         *.task файлы MediaPipe
scripts/        setup.sh, run.sh, stop.sh, check.sh
```

Python **не** содержит HTTP-сервера. Воркер камеры общается с API через stdin/stdout (JPEG + JSON-метрики). Офлайн-анализ и обучение — CLI из очереди заданий.

## Настройки (примеры)

Через UI **Settings** или `PATCH /api/v1/settings`:

- `analysis_fps`, `process_width/height`, `stream_jpeg_quality`
- `pose_enabled`, `pose_num_poses`, `pose_min_detection/presence/tracking`
- `hands_enabled`, `hand_num_hands`, …
- `face_enabled`, …
- `tracker_iou_threshold`, `tracker_max_age`
- `novelty_threshold`, `uncertainty_threshold`, `auto_suggest_labels`, `explain_detections`
- `theme`, `language`

Все диапазоны и defaults — в `packages/shared`.

## Классы действий

По умолчанию поставляются **generic** классы (Вход/Выход человека, Взаимодействие, Рабочее действие, Жест, Простой, Аномалия…).  
Вы можете полностью заменить их под свою задачу через UI или API — платформа не знает, что такое «темперовка» или «выдача заказа».

## API (основные группы)

- Health / System / Settings / Classes / Sources
- Videos + analyze + poses
- MJPEG stream
- Events + clips + export
- Zones + Tracks
- Active Learning + Metrics + Datasets
- Models + Training + Evaluation
- Assistant (локальные объяснения)
- Mirage: `POST /api/v1/sources/:id/mirage`, `GET /api/v1/sources/:id/mirage`
- Maintenance / Retention

Полная документация: `http://127.0.0.1:8000/api/docs` после запуска.

## Проверка

```bash
npm run build
./scripts/check.sh
curl -s http://127.0.0.1:8000/api/v1/health
```

## Документация

- `AGENTS.md` — правила для агентов и разработчиков
- `docs/PRIVACY.md`, `docs/INSTALLATION.md`
- `CHANGELOG.md`

---

**EdgeVision Studio** — один и тот же стек для домашнего эксперимента, промышленного мониторинга и исследовательской лаборатории. Настраивайте, размечайте, обучайте, получайте объяснения — всё локально и на MediaPipe.
