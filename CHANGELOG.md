# Changelog

## Unreleased — интерактивный Live

### Добавлено
- Action pipeline: `to-dataset` создаёт capture → `videos(synthetic=1)` → `analyze_video` → pose JSONL → `annotations` → `dataset_items`.
- `prepare_object_dataset.py`: COCO/YOLO из live-export.
- Pinch zoom, keyboard shortcuts, audit live-annotations/to-dataset.
- `LiveStage` для Mac и телефона: пауза, zoom/pan/fit, bbox, контекстное меню/long-press, in/out, клип, действие, live-датасет.
- Live отбрасывает битые JPEG и пишет `invalid_frame`; авто-выбор камеры требует свежий кадр (<5 с), а не только `connected`.
- Live больше не прыгает между камерами после первичного выбора; MJPEG переподключается по `reconnect=N`; memory-restart пишет RSS в лог.
- RSS воркера теперь текущий, а не пик `ru_maxrss`; три битых кадра подряд перезапускают воркер; при смене камеры сбрасывается пауза/fid.
- Профили камер: full только у выбранной (`/sources/:id/focus`), остальные lite (640×360, 8 fps, без hands/objects); RSS lite-воркера ~150-220 МБ вместо 1.5+ ГБ.
- Pause берёт `latest_fid` из ring, а не из seq; bbox-draft хранится в ref; при ошибке кадра показывается «Кадр недоступен», а не чёрный экран.
- Lite-профиль больше не отключает Hands: Pose+Hands работают на всех камерах, Objects остаются только в full. Логи `hands_loaded`/`objects_loaded`.
- Live-аннотации: `live_object_annotations`, `live_action_annotations`, `dataset_live_items` (026).
- API live-аннотаций и `/datasets/:id/live-export`.
- Capture from/to + server pin + annotation_ids; `/buffer/meta/:fid`.

### Исправлено
- Auto object_events игнорируют person/мебель/TV.

### Проверено
- `npm test` — 116/116; `pytest` — 19/19; `npm run build` — 3/3.

## Unreleased — hardening по результатам аудита

### Исправлено
- PIN-защита распространена на весь `/api/*` и legacy `/stream`; публичны только `health`, `login` и `/api/docs`. PIN сравнивается constant-time.
- Hand Landmarker реально включается: `HANDS_ENABLED`/`HAND_OVERLAY`, единые имена `HAND_MIN_*_CONFIDENCE`, отрисовка кистей и переключатели в Settings.
- Диапазоны `PATCH /settings` берутся из `SETTING_RANGES`; `limits` содержит только принимаемые ключи, без несуществующих `face_*`/`tracker_*`.
- `EventGate` обновляет cooldown/merge из runtime-настроек без рестарта.
- Удаление аннотации, входящей в датасет, возвращает 409 вместо молчаливого изменения датасета.
- `.env` загружается при старте; `PRAGMA foreign_keys=ON` выставляется явно для существующих БД.
- Persisted-настройки `hands_enabled`, `hand_overlay`, `pose_overlay`, `show_points` снова применяются после рестарта.

### Добавлено
- Объектный конвейер: `tools/python/objects.py` (MediaPipe EfficientDet `.tflite`), `objects` в заголовке кадра; `ObjectTracker`/`InteractionEngine` получают данные.
- Каталог имущества, `object_events`, bbox-разметка (`016_objects.sql`), страница «Имущество», API `/assets*`, `/videos/:id/object-annotations`.
- ActivityEngine: телефон/готовка/обслуживание/простой/отсутствие по позе, кистям, объектам и зонам; `017_activity.sql`, `/activities`, страница «Действия».
- Аудио: `audio_worker.py` (sounddevice, ring, VAD, WAV), `AudioBridge`, сессии, ASR-job `transcribe.py` (faster-whisper), `dialogue.ts`, API `/audio*`, `/transcripts`, `/dialogues`, страница «Диалоги».
- NLE: `projects`/`timeline_tracks`/`timeline_items`/`renders` (`019_timeline.sql`), `timeline.ts` (ffmpeg concat + опциональное аудио + SHA-256), API `/projects*`, `/renders*`, страница «Таймлайн».
- Манифест клипа: SHA-256 и `manifest_json` (`020_clip_manifest.sql`).
- Auth: rate limit логина (429 после 5 попыток), ленивый `AUTH_SECRET` (подхватывает `.env`), PWA manifest/icon, `docs/REMOTE.md`.
- Настройки объектов в Settings; зоны `prep/counter/service` для триггеров.
- Кэш зон в `LiveBridge` (нет SQL на каждый кадр); `zone_id` в interaction-событиях.
- `ActivityEngine.flush` + закрытие stale activity/audio при старте; `AudioBridge` помечает сессию `interrupted` при exit.
- `detector_label` в каталоге и авто-сопоставление `object_events.catalog_id`; `fid` для кадра-доказательства.
- Retention аудио/транскриптов/рендеров; SHA-256 и манифест captures.
- Offline-аудио `AUDIO_INPUT=file.wav`; `check.sh` проверяет EfficientDet/sounddevice/faster-whisper.
- Rate-limit очищается, cookie `Secure` за HTTPS, audit log логина; `/pose-models` видит `.tflite`.
- Timeline: `out_ms=null` берётся из длительности источника, удаление сегментов; таймлайн UI.

### Проверено
- `npm run build` — 3/3 пакета.
- `npm test` — 113/113; `pytest tools/python/tests` — 19/19.
- Миграции 016–023 применяются на копии существующей `data/studio.db`; FK=1.
- `renderTimeline` собран вручную: 2 с MP4, SHA-256, манифест.
- Replay на `data/live/captures`: EfficientDet нашёл `person/chair`, Hands загрузились, `proc_fps` 5–6; offline WAV прошёл VAD/сессию.
- Не проверено вживую: микрофон, ASR-веса, реальная сцена.

## 0.6.x — Cactus Mirage: локальный VLM для кадра Live

### Добавлено
- `tools/python/mirage_describe.py` — CLI-обёртка над `cactus.Mirage` (сцена, объекты, OCR, маски), только локально.
- `MirageService` (`apps/api/src/mirage.ts`): сериализованные вызовы, таймаут, разбор JSON, сохранение в `mirage_observations`.
- API: `POST /api/v1/sources/:id/mirage` (по текущему кадру RingBuffer), `GET /api/v1/sources/:id/mirage` (история).
- Миграция `015_mirage.sql`.
- Live: карточка «Mirage (локальный VLM)» с кнопкой «Описать кадр», сценой, объектами, OCR и временем инференса.
- `GET /api/v1/vlm-models` — статус установки: версия `cactus-compute`, размер кэша весов, флаг включения, последний инференс.
- Страница «Модели»: секция «Локальные VLM» с версией, кэшем и кнопкой «Проверить на кадре».
- `tools/python/mirage_status.py` — статус модели без загрузки весов.
- Флаг `MIRAGE_ENABLED` (по умолчанию включён), зависимость `cactus-compute` в `tools/python/requirements.txt`.
- Тесты `mirage.test.ts` на разбор ответа инструмента.

### Замеры (macOS ARM64, кадр 640×360)
- Инференс ≈ 87–93 мс, инициализация модели в тёплом процессе ≈ 0.9–1.3 с.
- Пиковый RSS процесса инструмента ≈ 203 МБ; вызовы сериализуются.

## 0.5.x — MediaPipe Hands в рантайме

### Добавлено
- Воркер загружает Hand Landmarker (`HANDS_ENABLED=1`, `HAND_MODEL_PATH`) и добавляет `hands` (21×3 на руку) в v2-заголовок.
- Ошибка загрузки/инференса hands пишется в `#META#` и не останавливает Pose.
- Ресурсы освобождаются при остановке.

## 0.5.x — MediaPipe: реестр моделей и hot-swap

### Добавлено
- `GET /api/v1/pose-models`: список `models/*.task` с размерами.
- `POST /api/v1/sources/:id/pose-model`: переключение модели на лету через stdin (`model_path`), защита от path traversal.
- Воркер пересоздаёт `PoseDetector` при смене файла и откатывается с ошибкой, не роняя поток.
- Тест реестра и запрета чужого пути.

## 0.5.x — W1 UI: пауза, scrub, маркер, клип

### Добавлено
- Воркер отдаёт v2: `fid`, `wall_ms`, clean + burned JPEG, `poses` (33×3), `tracks`, `zones`.
- `LiveBridge` разбирает v2 по `sizes`, в кольцо пишет clean-кадр, в MJPEG — burned.
- Live: пауза/«К live», слайдер по буферу, «Маркер», «Клип 20 с», индикатор кадров/секунд.
- `/sources/:id/buffer/frame/:fid` показывает кадр из буфера при перемотке.
- Проверено: 118 кадров → MP4 9.8 с; e2e 19.

## 0.5.x — W1: live ring, маркеры, захваты

### Добавлено
- Миграция 011: `captures`, `markers`, `overlays`, `event_policies`, поля `events`.
- Кольцевой буфер подключён к `LiveBridge`: fid, wall_ms, meta, вытеснение по времени/байтам, pin.
- API: `GET /sources/:id/live`, `/buffer/frame/:fid`, `/buffer/meta`, `POST /markers`, `GET /markers`, `POST /sources/:id/captures`, `GET /captures`, `/captures/:id/file`, `/captures/:id/meta`.
- Сборка mp4 из JPEG-кадра буфера через ffmpeg image2pipe (`captures.ts`).
- Тесты: 2 API (маркер, пустой захват), ring buffer, протокол v2.

## 0.5.x — Live Director W0 + ring buffer

### Добавлено
- Контракты `FrameMetaV2`, `Marker`, `Overlay`, `Capture` и диапазоны ring/emit/review в `packages/shared`.
- Протокол кадров v2: clean + optional burned JPEG, `sizes`, обратная совместимость с v1; новые команды (`emit_fps`, `review_*`, `load_model`, `emit_keypoints`, `redact_heads`).
- `RingBuffer` в памяти: вытеснение по времени и байтам, pin, поиск по fid, `range`, `stats`.
- Тесты: 2 pytest v2, 3 vitest ring buffer.

## 0.5.x — M7: матрица прав

### Добавлено
- `apps/api/src/permissions.ts`: owner — всё; manager — всё, кроме изменения настроек; barista — только чтение.
- Middleware возвращает 403 на запись для роли без прав; без PIN-переменных доступ по-прежнему открыт.
- Тесты: unit матрицы, API-тест barista POST /shifts → 403.

## 0.5.x — M10.2: лимит памяти воркера

### Добавлено
- `WORKER_MAX_RSS_MB` (default 1500) и правило `shouldRestartForMemory`.
- Сторож перезапускает воркер при превышении RSS; кадры уже не очередь — хранится только последний кадр.
- Тесты границ и отключения правила (`0`/`NaN`).

## 0.5.x — M10.3: site_id в ключевых таблицах

### Добавлено
- Миграция 010: `site_id` (default `main`) в `events`, `videos`, `receipts`, `shifts`.
- Фильтры `?site_id=` для `GET /events`, `/videos`, `/receipts`, `/shifts`.
- API-тест: default `main`, другой site пуст.

## 0.5.x — M10.1: нагрузка MJPEG

### Добавлено
- `scripts/load_mjpeg.mjs` и `npm run load:mjpeg`: N клиентов, кадры/с и МБ/с.
- [docs/LOAD_TEST.md](docs/LOAD_TEST.md): результаты 3 и 5 клиентов на локальной машине.

## 0.5.x — M11: мобильная нижняя навигация

### Добавлено
- Нижняя панель на мобильном: Dashboard, Live, События, Сверка, Настройки; полное меню остаётся в бургере.
- Основной контент получил нижний отступ, чтобы панель не перекрывала страницы.
- Мобильный e2e: переходы через нижнюю панель.

## 0.5.x — M10.6: ротация логов

### Добавлено
- `apps/api/src/logger.ts`: JSON-строки в `data/logs/api.log`, ротация при 5 МБ в `.1`.
- Внутренние ошибки API пишутся в файл с путём и стеком.
- Тесты: порог ротации, переименование, безопасность при плохом пути.

## 0.5.x — M9.3: матрица ошибок

### Добавлено
- `build_confusion` в `train_baseline.py`: метки из объединения y_true/y_pred, без numpy.
- Валидационные метрики теперь включают `macro_f1` и `confusion_matrix`.
- Evaluation показывает матрицу ошибок выбранных экспериментов (диагональ — верные).
- pytest: 3 теста матрицы.

## 0.5.x — M5.6: плашка DEMO

### Добавлено
- Колонка `videos.synthetic` (миграция 009); загрузка с `?demo=1` помечает ролик синтетическим.
- Бейдж `DEMO` в списке «Библиотека».
- API-тест видимости флага.

## 0.5.x — M7.3/7.6: PIN-доступ и роли

### Добавлено
- Локальный PIN-доступ: `OWNER_PIN`, `MANAGER_PIN`, `BARISTA_PIN`; без переменных доступ открыт (текущий режим).
- `POST /api/v1/auth/login` выдаёт HttpOnly SameSite=Strict cookie с HMAC-подписью (секрет `AUTH_SECRET` или случайный на процесс).
- Middleware: 401 без входа, 403 для бариста на `/metrics` и `/reports/*`.
- Login-экран в UI: появляется только если сервер вернул 401.
- Тесты: unit подписи/ролей, API-сценарий 401 → login → 200, бариста 403 на метриках.

### Ограничение
- Роли покрывают только два чувствительных раздела; полная матрица прав и управление пользователями не реализованы.

## 0.5.x — M5.4: retention и квоты

### Добавлено
- Runtime-настройки `retention_video_days` и `retention_clip_days` (0 — бессрочно), env `RETENTION_*`, сохранение в SQLite.
- `POST /api/v1/maintenance/retention` с обязательным `dry_run` по умолчанию; видео с разметкой и активным анализом пропускаются.
- UI в «Настройках»: ползунки хранения, «Проверить старые данные» и явное «Удалить по политике».
- Тесты: 2 unit `expiredRows`, API dry-run.

## 0.5.x — M11 (частично): мобильные e2e и приватность

### Добавлено
- Мобильные e2e (390×844): меню, переход в «Смены» и «Настройки», отсутствие горизонтального скролла, «Очередь проверки».
- [docs/PRIVACY_REPORT.md](docs/PRIVACY_REPORT.md): данные, хранение, запреты, доступ, retention, бэкап, инцидент.

### Не сделано в M11
- Отдельная мобильная навигация-нижняя панель, оффлайн-режим, расширенный аудит доступности.

## 0.5.x — M10 (частично): метрики и бэкап

### Добавлено
- `GET /api/v1/metrics`: site_id, uptime, load, RSS API, задания по статусам, видео/ошибки, события, чеки, открытые алерты, камеры (`proc_fps`, `inference_ms`, `frame_age_ms`, `reconnect_count`).
- `SITE_ID` в конфигурации и `site_id` в `/system`.
- `scripts/backup.sh`: консистентный бэкап SQLite (`.backup`), видео/позы/миниатюры/модели/клипы; `data/backups/*` в `.gitignore`.
- Тест `/metrics`.

### Не сделано в M10
- Нагрузочный тест MJPEG, формальные лимиты памяти/очереди кадров, site_id в ключевых таблицах и фильтрах API, ротация логов.

## 0.5.x — M9: датасет, оценка, active learning

### Добавлено
- Сплит по видео без утечки (`apps/api/src/datasets.ts`), предупреждения в `stats_json` (одно видео, мало видео).
- Покрытие классов и дисбаланс: `GET /api/v1/datasets/:id/coverage`.
- Экран Evaluation: таблица экспериментов, accuracy/macro F1 из `metrics_json`, сравнение до трёх запусков.
- Очередь проверки: `GET /api/v1/active-learning` (события без решения + аннотации с confidence < 0.5), экран «Очередь проверки» со ссылками в разметку/события.
- Тесты: 4 unit-теста сплита и покрытия, e2e новых страниц.

### Не сделано в M9
- Матрица ошибок и per-class метрики в train-инструменте (9.3) — UI показывает то, что уже сохранено в эксперименте.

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

## [1.0.0-universal] — EdgeVision Studio

### Breaking / redesign
- Полностью убрана привязка к кофейне 6.7 COFFEE.
- Продукт переименован в **EdgeVision Studio**.
- DEFAULT_CLASSES заменены на domain-agnostic (вход/выход, взаимодействие, жест, аномалия…).
- Удалены из навигации и маршрутов: Чеки, Сверка, Смены.
- Пакеты переименованы `@edgevision/*`.

### MediaPipe 100%
- Pose + Hand + Face Landmarker в `tools/python/pose.py`.
- Расширенные runtime-настройки всех confidence и counts.
- Обновлённая палитра отрисовки (нейтральная indigo/green/orange).

### Настройки и обучение
- Значительно расширен `SETTING_RANGES` и `DEFAULTS` в shared.
- Добавлены novelty / uncertainty thresholds, explain_detections, auto_suggest_labels.
- Контракт `Explanation` для human-readable ответов модели.

### UI
- Брендинг и навигация обновлены под универсальный продукт.
- Mobile bottom bar теперь указывает на Active Learning вместо сверки.
