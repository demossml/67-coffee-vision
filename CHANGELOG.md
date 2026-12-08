# Changelog

## 0.3.1 — настройки видео и анализа из Studio

- Runtime-настройки: `analysis_fps`, `process_width/height`, `stream_jpeg_quality`, `stream_max_fps`
- API: `GET/PATCH /api/v1/settings` с валидацией диапазонов и соотношения сторон
- Применение на лету (без перезапуска Engine и переподключения камеры)
- Персистентность в SQLite (`app_settings`), применяется при старте
- Новые значения по умолчанию: 8 FPS, JPEG 85, 640×360, стрим 15 FPS
- Троттлинг анализа с допуском на дрожание таймера: proc_fps больше не падает вдвое
- MJPEG-стрим: ограничение частоты отдачи и корректное завершение при отключении клиента

## 0.3.0 — локальный продукт (этапы 3–6 без Cloudflare)

- SQLite MetaStore: videos, annotations (+ history), classes, models, datasets, experiments, events, zones, jobs
- BlobStore на диске: videos, poses, thumbnails, models
- Загрузка видео, миниатюры, офлайн-анализ поз (реальные t_ms)
- Annotation API + UI (интервалы, классы, удаление)
- Датасеты из разметки, baseline-обучение (sklearn LogisticRegression)
- Job runner: analyze_video, train_baseline
- Analytics summary, zones API
- Studio обновлён под реальные данные
- Режим: только localhost / LAN-настройка пользователя; Cloudflare не используется

## 0.2.0 — Этап 2

- Фикс бага `_loop` (обработка вне while)
- engine/ + Studio TypeScript каркас, API v1 health/sources/classes

## 0.1.0 — исходный прототип

## 0.4.0 — UI redesign (shadcn)

- Studio: shadcn/Radix, токены, Inter, Settings со Slider/Switch
- Python только Vision Engine
