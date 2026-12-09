# Changelog

## 0.5.x — M8: помощник v2

### Добавлено
- Интенты: чеки и сверка (`pos`), зоны (`zones`), смены (`shifts`), топ событий (`top_events`).
- Ответы строятся по реальным таблицам `receipts`, `reconciliations`, `zones`, `events`, `shifts`; пустые данные озвучиваются явно.
- POS-ответ показывает количество, сумму, статусы сверки и список «требует решения» с основанием.
- Ограничения в каждом ответе: правило по времени — не фискальное доказательство и не обвинение.
- Тесты: 4 unit-теста интентов, обновлён API-тест.

## 0.5.x — M7 (частично): смены и уведомления

### Добавлено
- Таблицы `shifts` и `alerts` (миграция 008), уникальный открытый алерт по `dedupe_key`.
- API смен: `GET/POST /api/v1/shifts`, `PATCH /api/v1/shifts/:id`, `GET /api/v1/shifts/:id/summary` (события по статусам, чеки и сумма, сверка, треки).
- API уведомлений: `GET /api/v1/alerts`, `PATCH /api/v1/alerts/:id/ack`, `POST /api/v1/alerts/run`.
- Правила: камера не в сети, доля `uncertain/unmatched` > 30% при ≥ 5 сверках, ошибки заданий за сутки.
- Экраны «Смены» (открыть/закрыть, сводка) и «Уведомления» (запуск правил, обработка).
- Тесты: API смен и KPI, API дедупликации и ack алертов, e2e новых страниц.

### Не сделано в M7
- Роли и PIN-доступ (7.3), ограничение видимости показателей (7.6).

## 0.5.x — M6.6–6.7: наблюдаемые интервалы и отчёт

### Добавлено
- `apps/api/src/reports.ts`: медиана/p90 интервалов присутствия и разницы «чек − начало присутствия».
- `GET /api/v1/reports/reconciliation` — сводка по статусам, интервалы и список `unmatched/uncertain`.
- Карточка «Наблюдаемые интервалы» на экране «Сверка» с явной оговоркой: это не измерение приготовления и не оценка сотрудника.
- Тесты: 4 unit-теста статистики и API-тест отчёта.

### Ограничение
- Полные тайминги «оплата → приготовление → выдача» невозможны без распознавания действий; показываются только наблюдаемые интервалы зон.

## 0.5.x — M6.4–6.5: сверка чеков и очередь решений

### Добавлено
- Таблица `reconciliations` (миграция 007) со статусами `matched / uncertain / unmatched / confirmed / rejected` и полосой `band`.
- Правило сопоставления `apps/api/src/reconcile.ts`: окно 10 минут, приоритет `zone_dwell > zone_exit > zone_enter`, при близких кандидатах — `uncertain`.
- `POST /api/v1/reconciliations/run`, `GET /api/v1/reconciliations`, `PATCH /api/v1/reconciliations/:id`.
- Экран «Сверка»: запуск, сводка, таблица «чек ↔ событие ↔ основание», подтверждение/отклонение человеком.
- Тесты: 5 unit-сценариев правила и API-тест run + PATCH, e2e открытия страницы.

### Не сделано в M6
- Тайминги оплата→приготовление→выдача (6.6) и отчёт расхождений (6.7).

## 0.5.x — M6 (частично): импорт чеков POS

### Добавлено
- Таблица `receipts` с уникальным `external_id`.
- Парсер локального JSON (`apps/api/src/pos_import.ts`): массив или `{receipts:[...]}`, проверка ID, даты, суммы, дублей.
- `POST /api/v1/pos/import` (идемпотентный импорт), `GET /api/v1/receipts`.
- Экран «Чеки»: загрузка JSON-файла или вставка текста, результат импорта, таблица чеков.
- Тесты: 2 unit парсера, API-тест импорта и дедупликации, e2e открытия страницы.

### Не сделано в M6
- Сверка чек↔событие (6.4), очередь расхождений (6.5), метрики таймингов (6.6), отчёт (6.7).

## 0.5.x — M5 (частично): клипы, экспорт, плеер

### Добавлено
- Клипы по событию через ffmpeg: `apps/api/src/clips.ts`, таблица `clips`, `POST /api/v1/events/:id/clip`, `GET /api/v1/clips`, `GET /api/v1/clips/:id/file` (Range).
- Экспорт событий в CSV: `GET /api/v1/events/export.csv`, кнопка «Экспорт CSV».
- Карточка события: создание и просмотр клипа.
- Плеер разметки: скорость 0.5–2×, покадровый шаг стрелками, J/L ±5 с, пробел — пауза.
- Тесты clipRange (4) и API клипов/CSV (3).

### Не сделано в M5
- Ring-buffer live-клипов (5.2) — требует явного opt-in и ограничения записи.
- Retention/квоты (5.4).
- Плашка DEMO для синтетических роликов (5.6).

## 0.5.x — M3–M4: трекинг, события и история решений

### Добавлено
- Протокол кадров v2: JSON-заголовок (треки, зоны, timestamp) + JPEG; обратная совместимость разбора.
- IoU-трекер (`tools/python/tracker.py`): стабильные ID, сглаживание bbox, удержание при коротком перекрытии, перелинковка после окклюзии. 4 pytest-теста.
- Таблица `tracks`, `GET /api/v1/sources/:id/tracks` и `GET /api/v1/tracks`, персистентность раз в секунду.
- Правило `zone_dwell`: длительное присутствие в зоне (≥ 60 с) создаёт отдельное событие.
- Append-only история решений `event_history`, `GET /api/v1/events/:id/history`.
- `POST /api/v1/events/batch` для пакетного подтверждения/отклонения.
- Экран «События»: выбор нескольких событий, карточка события, история решений.

## 0.5.0 — M0–M2: фундамент, источники, зоны

### Добавлено
- Zod-валидация всех изменяющих запросов API с единым форматом ошибок `{error:{code,message}}`.
- SQL-миграции (`apps/api/migrations`, таблица `schema_migrations`) вместо монолитной схемы.
- Vitest: 13 API-тестов; pytest: 6 тестов протокола воркера; Playwright e2e: 9 сценариев навигации.
- `WorkerPool`: отдельный Python-воркер на камеру, сторож перезапускает зависший поток.
- Таблица `sources` и CRUD `/api/v1/sources` (URL хранится только в env, в БД — имя переменной).
- Метрики источника: `last_frame_at`, `frame_age_ms`, `reconnect_count`; `GET /sources/:id/snapshot`.
- Страница «Камеры»: статусы, запуск/остановка/перезапуск, добавление источника.
- Зоны: геометрия в Python-воркере, гистерезис входа/выхода (2/4 кадра), события `zone_enter`/`zone_exit`.
- Редактор зон на кадре камеры (`/zones`), версионирование и удаление зон.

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

## 0.5.0 — монорепозиторий Turbo: TypeScript backend (Hono)

- Структура: `apps/web` (TypeScript UI), `apps/api` (TypeScript/Hono), `packages/shared`, `tools/python`.
- Backend перенесён с Python/FastAPI на TypeScript: Hono + node:sqlite; API v1, MJPEG, задания и валидация сохранены.
- Python оставлен только как инструменты: `stream_worker.py` (камера→JPEG через stdout), `analyze_video.py`, `train_baseline.py`.
- Runtime-настройки (FPS/JPEG/разрешение/FPS стрима) применяются к воркеру через stdin и сохраняются в SQLite.
- Сборка и dev — Turbo (`npm run build`, `npm run dev`); скрипты setup/run/stop/check обновлены.
