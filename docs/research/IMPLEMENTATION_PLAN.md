# План реализации EdgeVision Studio → операционный интеллект + аудио + локальный NLE

Дата: 2026-12-11. Основание: текущий код репозитория, `docs/research/BUG_AUDIT.md`, `docs/research/EXPERIMENTS.md`.
Статус: план и журнал выполнения. Часть пунктов уже реализована (см. ниже); нереализованное описано как работа.

## Статус выполнения (2026-12-11)

**Готово в коде и проверено сборкой/тестами:** auth на всех точках, rate limit, hands, контракт настроек, EventGate, защита датасета, `.env`, FK, объектный детектор + `object_events` + каталог имущества + bbox API, ActivityEngine, аудиоворкер + `AudioBridge` + сессии + ASR-job + детерминированный разбор диалога, проекты/таймлайн/рендер + SHA-256, PWA manifest, remote-документация.

**Не готово:** диаризация спикеров, UI bbox-разметки, прокси/субтитры в NLE, кастомный детектор соусов (нужны камера/датасет), выделение кофейной вертикали в пакет, мультисайт-фильтры. Модели EfficientDet/Whisper не входят в репозиторий; для живого прогона нужны веса и микрофон/камера.

Обозначения:
- **ФАКТ** — проверено в коде/замерах.
- **РЕШЕНИЕ** — архитектурный выбор этого плана.
- **S/M/L** — относительный объём: S ≈ одна итерация, M ≈ 2–3, L ≈ 4+.
- Календарных сроков нет: они зависят от данных, камер, микрофонов и решений владельца.

---

## 1. Что именно строим

### 1.1. Продукт

Локальная система, которая по видео и звуку отвечает на вопросы:
- что делает сотрудник (готовит, обслуживает, простаивает, использует телефон, моет, перемещается);
- что и когда взял/поставил/перенёс (предмет, зона, рука, время, доказательство);
- что говорит сотрудник и клиент (триггерная запись, транскрипт, диаризация, полный диалог);
- что было на смене (таймлайн, события, расхождения, доказательные клипы);
- как найти и смонтировать фрагмент локального архива (NLE на диске);
- как всё это смотреть удалённо, не вынося данные в облако.

### 1.2. Границы «полноценного видеоредактора»

**РЕШЕНИЕ:** NLE в этом проекте — не Premiere/DaVinci и не цветокоррекция/VFX. Это редактор доказательств и рабочих нарезок:
- импорт локальных видео/клипов/захватов;
- прокси и мгновенный скраб;
- несколько дорожек (видео/аудио/субтитры/маркеры);
- резка, перестановка, склейка, громкость, субтитры;
- поиск по событиям/транскриптам и вставка найденного в таймлайн;
- экспорт MP4 + SRT + манифест с SHA-256;
- многокамерная синхронизация по `wall_ms`.

Причина: текущие данные — `videos`, `clips`, `captures`, `markers`, `overlays`, `events` — уже образуют медиа-граф. Полноценная NLE-студия с VFX потребовала бы отдельного продукта и не опирается на существующий код.

### 1.3. Жёсткие ограничения (из `AGENTS.md` и текущей архитектуры)

- Всё локально: видео, аудио, транскрипты, модели — на диске; облачного inference нет.
- Нет распознавания личности: `person_id`, `track_id`, `speaker_id` анонимны и эфемерны. Face recognition не делаем.
- Hono — единственная HTTP-точка; Python — CLI/воркеры, без HTTP-сервера.
- Ядро доменно-агностично; кофейная/розничная логика — вертикальный пакет.
- Результат модели ≠ факт: `detected / uncertain / confirmed / rejected`.
- Не вести 24/7 запись без clip/retention-политики; аудио — только по триггеру и с согласием.

---

## 2. Фактическое состояние (что уже есть)

### 2.1. Работает

| Возможность | Где |
|---|---|
| Live-видео: RTSP → MediaPipe Pose → JPEG + метаданные | `tools/python/stream_worker.py`, `apps/api/src/live.ts` |
| Кольцевой буфер, пауза/скраб, маркеры, клипы | `apps/api/src/ringbuffer.ts`, `captures.ts`, `routes.ts`, `apps/web/src/pages/Live.tsx` |
| События зон, dwell, дебаунс, гистерезис | `apps/api/src/eventgate.ts`, `live.ts` (`handleZones`), `index.ts` |
| Треки людей, InteractionEngine для «рука ↔ объект» | `apps/api/src/object_tracker.ts`, `interaction_engine.ts` |
| Захваты/клипы/маркеры/overlays в БД и UI | миграции 005/011, `routes.ts`, `Live.tsx` |
| Библиотека видео, аннотации, датасеты, обучение baseline, модели | `routes.ts`, `datasets.ts`, `handlers.ts`, `tools/python/train_baseline.py` |
| Локальный VLM по кадру (Mirage) | `apps/api/src/mirage.ts`, `tools/python/mirage_describe.py` |
| Детерминированный ассистент и story по SQLite | `apps/api/src/assistant.ts`, `story.ts` |
| PIN-роли, настройки, runtime PATCH | `auth.ts`, `permissions.ts`, `config.ts`, `routes.ts` |
| PIN закрывает весь API и `/stream` (после hardening) | `app.ts`, `auth.ts` |
| Hands реально включаются и рисуются (после hardening) | `config.ts`, `live.ts`, `stream_worker.py`, `protocol.py` |

### 2.2. Мёртвое или отсутствующее

- **Objects:** `live.ts` уже читает `header.objects` и гоняет `ObjectTracker`/`InteractionEngine` (`live.ts:376`), но воркер `objects` не отдаёт; `objects_every`/`last_objects` объявлены и не используются (`stream_worker.py:48`). `setup.sh` скачивает `efficientdet_lite0.tflite`, но никто его не загружает.
- **Face:** `FaceDetector` только импортирован (`stream_worker.py:20`), настроек нет; в Live не работает.
- **Аудио:** в коде нет захвата, VAD, ASR, диаризации, транскриптов, аудио-БД и UI.
- **NLE:** нет проектов, таймлайна, дорожек, прокси, экспорта; есть только `clips.ts` (резка одного файла) и `captures.ts` (сборка MP4 из JPEG).
- **Удалённый доступ:** только `HOST=127.0.0.1` и PIN; нет VPN/tunnel, rate limit, отзыва сессий, аудита.
- **Объектная разметка:** `annotations` — только временные интервалы (`start_ms`/`end_ms`), bbox нет.
- **Кофейная вертикаль в ядре:** `/receipts`, `/reconciliations`, `/shifts`, `/alerts`, `/pos/import`, роль `barista` — живой код в ядре, противоречит `AGENTS.md` п.7.
- **Состояние зон после рестарта:** `lastZoneEnter` в памяти (`index.ts:24`) и `zoneInside` в `LiveBridge`; открытые сессии теряются.

### 2.3. Проверенный baseline

- `npm run build` — 3/3 пакета.
- `npm test` — 104/104; `pytest tools/python/tests` — 17/17.
- `./scripts/check.sh` — OK.
- Аудит: `docs/research/BUG_AUDIT.md`; воспроизведения: `experiments/audit/repro.mjs`.

---

## 3. Целевая архитектура

### 3.1. Потоки

```
Камера ──► stream_worker.py ──► LiveBridge ──► RingBuffer ──► MJPEG / кадры
                 │                    │
                 │                    ├─► ObjectTracker ─► InteractionEngine ─► object_events
                 │                    ├─► ActivityEngine ─► activity_events
                 │                    └─► Zone/EventGate ─► events
                 │
Микрофон ─► audio_worker.py ──► AudioBridge ──► audio_sessions ──► transcribe.py ──► transcripts
                 │                                    │
                 └─ VAD/ring/pre-roll                 └─► diarize.py ──► speaker_turns
                                                                  └─► dialogue.ts ──► analyses

SQLite ─► API (Hono) ─► React Studio
                     ├─► Timeline/Render (ffmpeg)
                     ├─► Search (FTS5 + события)
                     └─► Remote (VPN + PIN/session)
```

### 3.2. Новые модули

| Модуль | Тип | Назначение |
|---|---|---|
| `tools/python/objects.py` | Python CLI/класс | MediaPipe Object Detector |
| `apps/api/src/activity.ts` | TS | эвристики действий по позе/рукам/объектам/зонам |
| `tools/python/audio_worker.py` | Python worker | захват, VAD, ring, сегменты |
| `apps/api/src/audio.ts` | TS | `AudioBridge`: stdin/stdout, сессии, триггеры |
| `tools/python/transcribe.py` | Python CLI | ASR в JSON с таймкодами |
| `tools/python/diarize.py` | Python CLI | анонимная диаризация |
| `apps/api/src/dialogue.ts` | TS | связка транскрипта с событиями/таймлайном и анализами |
| `apps/api/src/timeline.ts` | TS | проект, таймлайн, рендер ffmpeg, манифест |
| `apps/api/src/audit.ts` | TS | аудит доступа/действий |
| `apps/api/src/verticals/retail/*` | TS | POS, каталог, рецепты, смены (вертикаль) |
| `packages/vertical-retail` | TS | контракты вертикали |
| `apps/web/src/pages/Timeline.tsx` | React | NLE |
| `apps/web/src/pages/Dialogues.tsx` | React | аудио/диалоги |
| `apps/web/src/pages/Assets.tsx` | React | имущество/события объектов |

### 3.3. Данные: новые миграции

Существующие миграции 001–015 не переписываем. Новые:

- `016_objects.sql` — `object_catalog`, `object_events`, `object_annotations`, поля зоны/доказательства в `interaction_events`.
- `017_activity.sql` — `activity_windows`, `activity_labels`; типы `activity` в `events` не требуют новой таблицы, но нужен индекс.
- `018_audio.sql` — `audio_sources`, `audio_sessions`, `audio_segments`, `transcripts`, `transcript_segments`, `speaker_turns`, `dialogue_analyses`.
- `019_timeline.sql` — `projects`, `timeline_tracks`, `timeline_items`, `renders`, `proxies`, `search_index` (FTS5).
- `020_remote.sql` — `audit_log`, `login_attempts`, `session_revocations` (или `sessions`).
- `021_zone_sessions.sql` — `zone_sessions` для F-09.
- `022_retail.sql` — `pos_transactions`, `catalog_items`, `recipes`, `recipe_components`, `staff_scorecards` (вертикаль; старые `receipts`/`reconciliations` остаются как legacy-данные).

**Почему:** `migrate.ts` применяет файлы по порядку и пишет `schema_migrations`; добавлять таблицы безопаснее, чем менять существующие. `PRAGMA foreign_keys` теперь выставляется явно в `Db`.

---

## 4. Трассировка требований

| Требование владельца | Сейчас | Пункты плана |
|---|---|---|
| Что делает сотрудник | только поза/зоны, действий нет | P2.1–P2.6 |
| Что взял/поставил/унёс | `interaction_events` есть, но objects не приходят | P1.1–P1.4 |
| Из каких соусов готовит | объектной разметки и кастомной модели нет | P1.5–P1.7, P6.3 |
| Аудио по триггеру | отсутствует | P3.1–P3.4 |
| Расшифровка и полный диалог | отсутствует | P3.5–P3.7 |
| Видеоредактор на диске | только `clips.ts` и `captures.ts` | P4.1–P4.7 |
| Удалённый доступ | localhost + PIN | P5.1–P5.7 |
| Не только видео | есть события/маркеры/позы, нет аудио/POS/имущества | P1, P3, P6 |
| Приватность/локальность | частично; `PRIVACY.md` устарел | P0.10, P3.4, P5.6 |

---

## 5. Phase 0 — стабилизация (S, частично готово)

### P0.1. Auth на всех точках — **готово**
- **Почему:** `/api/start`, `/api/stop`, `/stream` были без PIN; при удалённом доступе это утечка.
- **Как сделано:** `app.use("/api/*")` + `app.use("/stream")`, публичны `health/login/docs`; PIN сравнивается constant-time (`auth.ts`, `app.ts`).
- **Приёмка:** тест в `api.test.ts` — 401 без cookie, 200 с cookie; `/health` и `/docs` публичны.

### P0.2. Hands — **готово**
- **Почему:** `HANDS_ENABLED` не выставлялся, имена `HAND_MIN_*` не совпадали, кисти не рисовались.
- **Как:** `handsEnabled`/`handOverlay` в `RuntimeSettings`, env, PATCH, UI; `draw_hand` в воркере; пороги при hot-swap.
- **Приёмка:** PATCH `hands_enabled:false` → false; воркер с `HANDS_ENABLED=1` создаёт детектор. Нужен прогон с реальной камерой.

### P0.3. Контракт настроек — **готово**
- **Почему:** UI отдавал лимиты 30/1920/1080, Zod резал 15/1280/720; несуществующие `face_*`/`tracker_*` попадали в `limits`.
- **Как:** Zod из `SETTING_RANGES`; `LIMIT_KEYS` только для принимаемых ключей; тест границ.
- **Приёмка:** `settings limits совпадают с PATCH-схемой` (тест).

### P0.4. EventGate — **готово для cooldown/merge**
- **Почему:** `gate` создавался один раз; PATCH не влиял до рестарта.
- **Как:** `gate.update({...config.settings})` в `onZone` (`index.ts`).
- **Остаток:** удалить мёртвые `shouldEnter/shouldExit` или использовать их в общем движке.

### P0.5. Датасет при удалении аннотации — **готово**
- **Почему:** `deleteAnnotation` молча удалял `dataset_items` (`db.ts:211`).
- **Как:** `countDatasetItemsForAnnotation` + 409 в `DELETE /annotations/:id`.
- **Приёмка:** тест «не удаляет аннотацию из датасета».

### P0.6. `.env` и FK — **готово**
- **Почему:** `.env` не читался; FK зависели от миграции 001/умолчания рантайма.
- **Как:** `process.loadEnvFile()` до `Config`; `PRAGMA foreign_keys=ON` в конструкторе `Db`.
- **Приёмка:** `config.test.ts`; существующая БД открывается с FK.

### P0.7. Rate limit и сессии (S)
- **Почему:** PIN 4 цифры, 200 попыток подряд не блокируются (R6); `AUTH_SECRET` случайный на процесс (`auth.ts:6`), сессии умирают при рестарте.
- **Как:**
  - `AUTH_SECRET` в `.env`/`data/secret`; если PIN задан, а секрета нет — предупреждение/отказ старта.
  - `login_attempts`/`session_revocations` в SQLite или in-memory с TTL; ключ — IP + устройство; задержка/429 после N ошибок; сброс после успеха.
  - Cookie `Secure` при `X-Forwarded-Proto=https`; `HttpOnly`, `SameSite=Strict` уже есть.
- **Файлы:** `auth.ts`, `app.ts`, `apps/api/migrations/020_remote.sql`.
- **Приёмка:** после N ошибок 429; рестарт не ломает выданные сессии (если секрет стабилен); тест на rate limit.

### P0.8. Zone sessions (S/M)
- **Почему:** `lastZoneEnter` в памяти (`index.ts:24`), `zoneInside` в `LiveBridge`; рестарт теряет открытые сессии, dwell пишется только на выходе (`index.ts:88`).
- **Как:**
  - `zone_sessions(id, camera_id, zone_id, track_id, started_ms, ended_ms, last_seen_ms, status)`.
  - При `onZone(present=true)`: upsert открытую сессию; при `false`: закрыть и записать `zone_exit`/`zone_dwell`.
  - При старте API: закрыть «осиротевшие» сессии с `ended_ms = last_seen_ms` и флагом `stale`.
  - Dwell по таймеру, а не только на выходе: периодический job/тик раз в минуту.
- **Файлы:** `index.ts`, `live.ts`, `db.ts`, миграция 021.
- **Приёмка:** тест: вход → рестарт `WorkerPool`/API → выход; одна сессия с корректной длительностью; долгое присутствие даёт dwell без выхода.

### P0.9. Манифест клипа (S)
- **Почему:** `clips.ts` режет `-ss` до `-i` + `-c copy`; фактические границы отличаются от запрошенных (R7: 7.08 с вместо 5, старт 10 с вместо 12); хеша/манифеста нет.
- **Как:**
  - В `clips` добавить `actual_start_ms`, `actual_end_ms`, `sha256`, `manifest_json`.
  - `ffprobe` после резки; `crypto.createHash` по файлу; писать в БД.
  - Для доказательных клипов — опция перекодирования (`-ss` после `-i` или `-c:v libx264`) с точными границами.
- **Файлы:** `clips.ts`, `routes.ts`, миграция.
- **Приёмка:** клип имеет реальные границы и SHA-256; тест на GOP 10 с.

### P0.10. Face и приватность (S)
- **Почему:** `FaceDetector` импортирован и не используется; README/AGENTS обещают Face; распознавание личности запрещено.
- **Как:** **РЕШЕНИЕ** — не реализовывать face recognition. Либо удалить обещание и импорт, либо использовать Face Landmarker только для позы головы (без эмбеддингов) и явно запретить идентификацию. `docs/PRIVACY.md` переписать: сейчас он говорит «видео не сохраняется», хотя `captures`/`clips` сохраняют.
- **Приёмка:** в UI/README нет обещания идентификации; в `PRIVACY.md` перечислены видео, аудио, транскрипты, сроки, доступ.

### P0.11. Кофейный legacy (M)
- **Почему:** `/receipts`, `/reconciliations`, `/shifts`, `/alerts`, `/pos/import`, роль `barista` — в ядре; страницы Receipts/Reconciliation/Shifts не подключены к роутеру.
- **Как:** вынести в `apps/api/src/verticals/retail` и `packages/vertical-retail`; ядро оставляет только универсальные `assets`, `events`, `transcripts`, `timeline`. Таблицы не удалять: миграция данных/адаптеры. Роль `barista` переименовать в `operator` с миграцией токенов/UI.
- **Приёмка:** `apps/api/src/routes.ts` не содержит retail-маршрутов; тесты вертикали отдельно; старые данные читаются.

### P0.12. Версии (S)
- **Почему:** `package.json`/health — 0.5.0, CHANGELOG — 0.6.x, Mirage уже в коде.
- **Как:** единый источник версии; health берёт из package/константы; CHANGELOG синхронизировать.
- **Приёмка:** `/api/v1/health.version` совпадает с `package.json`.

---

## 6. Phase 1 — объекты, имущество, «что взял» (M/L)

### P1.1. Детектор объектов в воркере (M)
- **Почему:** `live.ts:376` уже готов принимать `objects`, `ObjectTracker` и `InteractionEngine` написаны, `setup.sh` скачивает `efficientdet_lite0.tflite`; не хватает только производителя данных (`stream_worker.py:48` — мёртвые `objects_every`/`last_objects`).
- **Как:**
  - Новый `tools/python/objects.py`: класс `ObjectDetector` на `mediapipe.tasks.python.vision.ObjectDetector`; модель `models/efficientdet_lite0.tflite`; метод `detect(rgb, ts_ms)`; bbox нормализованный `[x, y, w, h]` — именно в таком виде `live.ts:376` уже конвертирует в `xyxy`.
  - В `stream_worker.py`: env `OBJECTS_ENABLED`, `OBJECT_MODEL_PATH`, `OBJECT_EVERY_N`, `OBJECT_MIN_SCORE`; инициализация по аналогии с `hands_detector`; вызов раз в N кадров; `objects` в заголовок; ошибки — `log_meta(objects_error=...)`, поток не падает.
  - `setup.sh`: вынести скачивание `efficientdet_lite0.tflite` из вложенного `if [ ! -f hand_landmarker.task ]`; сейчас при наличии руки модель объектов не скачивается.
  - `Config`/Zod/`shared`: `objects_enabled`, `object_min_score`, `object_every_n`; `live.ts` env; PATCH restart.
  - `FrameMetaV2`: добавить `objects` и `detectors` counts (сейчас `detectors` в контракте есть, но воркер их не заполняет).
- **Файлы:** `tools/python/objects.py` (новый), `stream_worker.py`, `protocol.py`, `scripts/setup.sh`, `apps/api/src/config.ts`, `live.ts`, `schemas.ts`, `packages/shared/src/index.ts`.
- **Приёмка:** на тестовом кадре с бутылкой/кружкой `header.objects` непустой; `interaction_events` появляются; FPS не падает ниже целевого на выбранном `OBJECT_EVERY_N`; pytest с фейковым детектором.
- **Риск:** EfficientDet Lite0 — COCO-классы, соусы не различает; это P1.5.

### P1.2. Включить ObjectTracker/InteractionEngine и связать с зонами (M)
- **Почему:** `ObjectTracker` (`object_tracker.ts`) и `InteractionEngine` (`interaction_engine.ts`) уже есть; `live.ts` их вызывает, `index.ts` пишет `interaction_events`; без `objects` цепочка мертва.
- **Как:**
  - После P1.1 проверить поток: `live.ts:376` → `ObjectTracker.update` → `InteractionEngine.update` → `deps.onInteractions` → `db.insertInteraction`.
  - Добавить в `interaction_events` поля `zone_id`, `evidence_fid`, `evidence_key`; вычислять зону по центру объекта (полигоны уже в `zones`, `point_in_polygon` есть в Python; в TS добавить общий helper в `packages/shared` или `zones.ts`).
  - Для `object_pickup`/`object_placed` автоматически дергать `RingBuffer.range` и собирать короткий MP4 через `captures.ts`/`encodeJpegFrames`; сохранять `capture_id`.
- **Файлы:** `live.ts`, `interaction_engine.ts`, `index.ts`, `captures.ts`, `db.ts`, миграция 016.
- **Приёмка:** на видео «взял кружку» появляется событие с зоной и клипом; тест `interaction_engine.test.ts` расширен сценарием pickup/place; клип открывается.

### P1.3. Каталог имущества и события объектов (M)
- **Почему:** `interaction_events` хранит тип/лейбл, но нет каталога, единиц и остатков; «что взял» без каталога не отвечает на вопрос.
- **Как:**
  - `object_catalog(id, site_id, name, sku, kind, unit, critical, metadata_json)`.
  - `object_events(id, camera_id, zone_id, object_track_id, catalog_id, type, ts_ms, confidence, status, evidence_capture_id, source)`; типы `appeared`, `picked`, `carried`, `placed`, `consumed`, `missing`.
  - API: `/api/v1/assets`, `/api/v1/assets/events`, `/api/v1/assets/:id/history`; фильтры site/zone/time.
  - UI: `Assets.tsx` — список, история, клип-доказательство, ручная коррекция.
  - Связь с человеком: только анонимный `track_id` + зона/активность; не лицо.
- **Файлы:** миграция 016, `db.ts`, `routes.ts`, `packages/shared`, `apps/web/src/pages/Assets.tsx`, `apps/web/src/app/App.tsx`.
- **Приёмка:** для тестового сценария «взял бутылку» — запись в `object_events`, видна в UI, есть клип; ручная коррекция меняет статус, не удаляя исходное событие.

### P1.4. Объектная разметка (bbox) (M)
- **Почему:** `annotations` — только временные интервалы (`start_ms`/`end_ms`); для кастомных объектов/соусов нужна bbox-разметка.
- **Как:**
  - `object_annotations(id, video_id, frame_ms, class_id, bbox_json, track_id, source, status, created_at)`.
  - `Annotation.tsx`: на паузе рисовать прямоугольник на кадре (canvas поверх `<img>`/`<video>`), сохранять bbox; горячие клавиши; список.
  - API: `/api/v1/videos/:id/object-annotations`; экспорт COCO/YOLO в `exports/`; датасет `task="object_detection"` (в `datasets` уже есть `task`).
  - `splitByVideo` можно переиспользовать (уже делит по видео).
- **Файлы:** миграция 016, `routes.ts`, `db.ts`, `Annotation.tsx`, `datasets.ts`, `handlers.ts`.
- **Приёмка:** 20 bbox на тестовом видео сохраняются/читаются; экспорт открывается; split не разрывает видео.

### P1.5. Кастомный детектор соусов/ингредиентов (L, зависит от данных)
- **Почему:** COCO-детектор не различает соусы; текущие камеры 640×360/1280×720 не дают нужной детализации. Обещать «из каких соусов» на текущем кадре нельзя.
- **Как:**
  - Требования к съёмке: overhead-камера 1080p/4K над станцией приготовления, равномерный свет, фиксированные места бутылок; иначе — barcode/RFID/весы как более надёжный источник.
  - Собрать 500–2000 bbox на класс (соус/сироп/ингредиент), разметка через P1.4.
  - `tools/python/train_detector.py`: обучение/конвертация в `.task`/`.tflite`; регистрация в `models` (таблица уже есть, `registry`/`upsertModel`), hot-swap как у позы.
  - `OBJECT_CLASS_MAP` в вертикальном пакете: `catalog_id` ↔ класс детектора.
- **Приёмка:** mAP@0.5 на отложенной выборке; отдельный порог; ложные срабатывания; решение «пригодно/нет» по замеру, а не по обещанию.
- **Риск:** без новой камеры и данных пункт не выполняется; это ограничение физики, не кода.

### P1.6. Зоны хранения/полок (S)
- **Почему:** `zones` есть, `purpose` есть, но имущество не привязано к местам.
- **Как:** `zones.kind`/`purpose` = `shelf`, `fridge`, `prep`, `counter`; `Assets` показывает остаток по зоне; событие `missing` при исчезновении объекта из зоны дольше N секунд.
- **Приёмка:** объект, ушедший из зоны, даёт `missing`/`placed`; ложные срабатывания настраиваются.

### P1.7. Re-ID объектов (M, опционально)
- **Почему:** `ObjectTracker` — IoU-only (`object_tracker.ts`), ID теряется при окклюзии; одинаковые бутылки путаются.
- **Как:** tracklet-merge по цвету/гистограмме/эмбеддингу (не биометрия человека); хранить `object_uid` в `object_events`; ручное слияние в UI.
- **Приёмка:** на тестовом сценарии с перекрытием число разрывов уменьшается; метрика ID switches до/после.

---

## 7. Phase 2 — действия сотрудников (M)

### P2.1. ActivityEngine на существующих данных (M)
- **Почему:** в заголовке уже есть `poses`, `hands`, `tracks`, `zones`, после P1 — `objects`; отдельная модель для MVP не нужна.
- **Как:** `apps/api/src/activity.ts` — конечный автомат на кадр:
  - `phone_use`: объект `cell phone` + кисть у головы/экрана + длительность;
  - `preparing`: кисти в зоне `prep` + объект/инструмент + движение;
  - `serving`: зона `counter` + передача объекта;
  - `idle`: нет движения/track history за N секунд;
  - `cleaning`: движения в зоне мойки/стола без объекта заказа;
  - `absent`: нет позы в зоне.
  - Выход: `{type, track_id, zone_id, confidence, evidence_fid, started_ms}`; сохранять в `activity_windows`/`events`.
- **Файлы:** `activity.ts` (новый), `live.ts`, `index.ts`, `db.ts`, миграция 017.
- **Приёмка:** на 10–20 размеченных клипах precision/recall по каждому классу; телефон не срабатывает на кружку у уха; тест state machine.

### P2.2. Телефон: правила и доказательство (S)
- **Почему:** владелец явно спрашивает «ковыряется в телефоне или готовит».
- **Как:** объект `cell phone` (COCO) + pose wrist/nose/ear расстояния + длительность > N секунд; статус `detected/uncertain/confirmed`; сохранять кадр/клип; не обвинять автоматически.
- **Приёмка:** на размеченном наборе false positives; порог в настройках; UI показывает «телефон, 42 с, evidence».

### P2.3. Обучемая модель действий (M, после накопления данных)
- **Почему:** эвристики хрупкие; `train_baseline.py` уже умеет LogisticRegression на усреднённых позах (`loadPoseWindow`/`meanVector` в `handlers.ts`).
- **Как:** `tools/python/train_activity.py` на окнах pose/hand/object-фич; метки из `activity_labels`; модель в `models`; инференс в воркере или `activity.ts` (коэффициенты JSON); active learning из `ActiveLearning.tsx`.
- **Приёмка:** macro-F1 на val; сравнение с эвристикой; модель не хуже на отложенных сменах.

### P2.4. Смена и таймлайн действий (M)
- **Почему:** владельцу нужен обзор смены, а не сырые события.
- **Как:** `Shift` как временное окно (не обязательно кофейная сущность) + `/activity` API; UI `Shift.tsx`/`Activity.tsx`: лента действий, фильтры, клипы, длительности, телефон/простой.
- **Приёмка:** смена собирается из событий; экспорт CSV/JSON; переход к клипу.

### P2.5. Story/assistant (S)
- **Почему:** `story.ts` уже склеивает события в текст; `assistant.ts` отвечает по SQLite.
- **Как:** добавить activity/object/audio-события в `buildStory`; новые интенты ассистента («что делал сотрудник», «кто брал»), evidence со ссылками на клипы/транскрипты.
- **Приёмка:** ответ содержит событие и ссылку на доказательство; нет ответа без данных.

---

## 8. Phase 3 — аудио и диалоги (L)

### P3.1. Модель аудио-источников и сессий (S)
- **Почему:** аудио в коде нет; нужна отдельная сущность, не смешивать с `sources` камер.
- **Как:** `audio_sources(id, name, kind, device_ref, enabled, site_id)`, `audio_sessions(id, source_id, camera_id, zone_id, t0_wall_ms, t1_wall_ms, trigger, status, consent, wav_key, duration_ms, bytes)`.
- **Приёмка:** миграция; API CRUD; тест.

### P3.2. AudioBridge + audio_worker.py (L)
- **Почему:** воркер камеры уже использует stdin/stdout; аудио должно жить по той же модели, без HTTP на Python.
- **Как:**
  - `tools/python/audio_worker.py`: захват через `ffmpeg` (macOS `avfoundation`, Linux `alsa`, RTSP — по URL) в PCM 16 кГц mono; ring 20–30 с; VAD (webrtcvad, позже Silero); команды stdin `start`, `stop`, `config`; файлы WAV в `data/audio/<source>/`; stdout `#AUDIO#{...}` с путями/длительностью; stderr `#META#`.
  - `apps/api/src/audio.ts`: `AudioBridge` по образцу `LiveBridge`: spawn, парсинг JSON, `trigger(cameraId, zoneId, wallMs)`, `stop`, статус; запись `audio_sessions`.
  - `index.ts`: запуск `audio.start()`; `onZone` вызывает `audio.trigger`, если `zone.audio_trigger=1`.
  - `zones` миграция: `audio_trigger INTEGER DEFAULT 0`; UI Zones.
- **Приёмка:** синтетический/реальный микрофон: триггер даёт WAV с pre-roll; тишина закрывает сессию; процесс не падает при отсутствии устройства; тест парсера.
- **Риск:** разрешения macOS на микрофон; фоновый шум; echo. Это инфраструктурный риск, не код.

### P3.3. Триггер «подошёл клиент» (M)
- **Почему:** запись всего — запрещена политикой и бессмысленна; нужен событийный триггер.
- **Как:** зона `counter/service` + человек в зоне + (опционально) второй человек; `eventDwellMs`/debounce уже есть; `audio.trigger` с pre-roll; стоп по VAD-тишине 3–5 с и минимальной длительности; ручная кнопка в Live.
- **Приёмка:** вход в зону → сессия; уход/тишина → стоп; нет триггера от прохода мимо; параметры в настройках.
- **Риск:** ложные триггеры; политика consent.

### P3.4. Хранение, согласие, retention (M)
- **Почему:** аудио — самые чувствительные данные; `PRIVACY.md` сейчас не описывает даже видео.
- **Как:** `consent`/`notice` поля; режимы `off`, `trigger_only`, `manual`; retention в днях; шифрование at rest (опционально, файловая система); удаление через существующий `retention` job; аудит доступа; UI-предупреждение.
- **Приёмка:** аудио по умолчанию off; retention удаляет WAV/транскрипт; в логах нет сырого текста без доступа.

### P3.5. ASR (L)
- **Почему:** нужен полный текст с таймкодами; текущий `assistant.ts` — только SQL, ASR нет.
- **Как:**
  - `tools/python/transcribe.py --input wav --output json --model ... --language ru`; первый бэкенд — `faster-whisper` (CPU/GPU, локальные веса); альтернатива GigaAM выбирается по E4.
  - `handlers.ts` job `transcribe_audio`; `JobRunner` уже есть; результат: `transcripts`, `transcript_segments` (start/end/text/words/confidence).
  - Для near-real-time позже — persistent `asr_worker.py`; сначала job после закрытия сессии.
- **Приёмка:** WER/CER на E4-наборе; RTF; таймкоды; пунктуация; отсутствие сети.

### P3.6. Диаризация и роли (L)
- **Почему:** «кто говорит» нужно для диалога; биометрическая идентификация запрещена.
- **Как:** `tools/python/diarize.py` (pyannote или потоковая) → анонимные `speaker_1..N`; `speaker_turns`; роль `staff/customer` — эвристика по зоне/порядку/триггеру, с ручной коррекцией; без voiceprint/идентификации.
- **Приёмка:** DER на E5; корректное число спикеров; короткие реплики; ручная правка роли.

### P3.7. Анализ диалога (M)
- **Почему:** владельцу нужен не только текст, но и «что сказали, соблюдён ли скрипт».
- **Как:** `dialogue.ts` + `assistant.ts`: детерминированные правила (приветствие, уточнение, upsell, прощание, конфликт) по сегментам; опционально локальный LLM (llama.cpp/Ollama) только для саммари, с цитатами; хранить `dialogue_analyses` с evidence-сегментами.
- **Приёмка:** каждое утверждение имеет сегмент/цитату; нет галлюцинаций без источника; тест на эталонном диалоге.

### P3.8. UI диалогов и поиск (M)
- **Почему:** без UI аудио бесполезно.
- **Как:** `Dialogues.tsx`: список сессий, waveform (wavesurfer.js или canvas), транскрипт с таймкодами, роли, переход к видео, фильтры по камере/зоне/дате; поиск FTS5 по транскриптам; ссылка из `Events`/`Assets`.
- **Приёмка:** клик по реплике открывает видео на том же `wall_ms`; поиск находит фразу; права роли.

### P3.9. Синхронизация A/V (S)
- **Почему:** `FrameMetaV2` имеет `ts_ms`/`wall_ms`, аудио — `t0_wall_ms`; без общей шкалы диалог не привязать к видео.
- **Как:** хранить `clock_offset_ms` на источник; сверка по хлопку/маркеру; NTP; при расхождении > порога — предупреждение; таймлайн использует `wall_ms`.
- **Приёмка:** клик по реплике попадает в кадр ±200 мс на тестовой записи.

---

## 9. Phase 4 — локальный NLE (L)

### P4.1. Модель проекта и таймлайна (M)
- **Почему:** сейчас есть только отдельные `clips`/`captures`; нет проекта и дорожек.
- **Как:** `projects(id, name, site_id, created_at, updated_at, settings_json)`, `timeline_tracks(id, project_id, kind, name, sort, muted, locked)`, `timeline_items(id, track_id, source_kind, source_id, in_ms, out_ms, start_ms, duration_ms, transform_json, text, style_json, sort)`, `renders`.
- **Приёмка:** миграция; CRUD; валидация Zod; тест.

### P4.2. Прокси и миниатюры (M)
- **Почему:** браузер не должен декодировать 4K/часовые файлы.
- **Как:** job `make_proxy` в `handlers.ts`: ffmpeg `-vf scale=960:-2 -c:v libx264 -preset veryfast -crf 28 -c:a aac`; `videos.proxy_key` (миграция) или `proxies`; прогресс через существующий `Progress`; `fileResponse`/`rangeResponse` уже есть (`routes.ts:850`).
- **Приёмка:** 1 ч видео → прокси; время/размер; `<video>` играет с range; оригинал не меняется.

### P4.3. Timeline API и рендер (L)
- **Почему:** `clips.ts` умеет только один cut; нужна сборка нескольких источников.
- **Как:**
  - `apps/api/src/timeline.ts`: типы, валидация, `buildFfmpegArgs(project)`; для одинаковых кодеков — concat, иначе filter_complex; аудио `amix`; субтитры `subtitles`/`drawtext`; выход `renders/<id>.mp4`.
  - API: `GET/POST /projects`, `GET/PATCH /projects/:id`, `POST /projects/:id/render`, `GET /renders/:id/file`.
  - Манифест: `sha256`, длительность, источники, фактические границы, параметры — в `renders.manifest_json`.
- **Приёмка:** проект из 3 клипов + аудио + субтитр экспортируется; манифест проверяется; повторный рендер идемпотентен.

### P4.4. UI таймлайна (L)
- **Почему:** без визуального редактора это API, а не инструмент.
- **Как:** `Timeline.tsx`:
  - left: медиа/события/транскрипты/поиск;
  - center: `<video>` с прокси, playhead, клавиши;
  - bottom: дорожки (canvas/DOM), drag/trim, snap, zoom;
  - right: свойства, субтитры, громкость;
  - кнопки: сохранить, рендер, экспорт SRT/MP4.
  - Использовать существующие `Button/Card/Slider` и `api.ts`; новые зависимости — только если без них нельзя (wavesurfer для аудио).
- **Приёмка:** собрать 60-секундный клип из событий, добавить субтитр, экспортировать, открыть; e2e Playwright.

### P4.5. Поиск и доказательства (M)
- **Почему:** NLE должен начинаться с «найди инцидент», а не с ручного скролла.
- **Как:** FTS5 по `transcripts`/`events`/`object_events`; `/api/v1/search?q=`; результаты с `source_kind/source_id/start_ms`; кнопка «в таймлайн»; фильтры по камере/зоне/классу/сотруднику (анонимный track).
- **Приёмка:** поиск «взял бутылку»/фраза из диалога → результат → таймлайн; точность на тестовом наборе.

### P4.6. Многокамерность (M)
- **Почему:** `captures`/`events` уже имеют `camera_id`; `wall_ms` есть.
- **Как:** таймлайн-элементы с `source_kind=capture/video/clip`; синхронизация по `wall_ms`; переключение камеры; аудио-дорожка от `audio_sessions`.
- **Приёмка:** 2 камеры + микрофон синхронизированы; переключение не рассинхронизирует.

### P4.7. Экспорт и целостность (S)
- **Почему:** доказательный клип должен быть проверяемым.
- **Как:** SHA-256, манифест, `Content-Disposition`, опционально подпись; `pinned`/legal hold для `renders`/`clips` (сейчас `pinned` только у `captures`).
- **Приёмка:** хеш совпадает; манифест содержит источники/границы; retention не удаляет pinned.

---

## 10. Phase 5 — удалённый доступ и безопасность (M)

### P5.1. Auth/session hardening (S, часть P0.7)
- **Почему:** PIN 4 цифры, нет rate limit, секрет случайный; удалённый доступ увеличивает риск.
- **Как:** стабильный `AUTH_SECRET`; лимит попыток; отзыв сессий; аудит; cookie `Secure` за TLS; `SameSite=Strict` уже есть.
- **Приёмка:** 429 после N ошибок; сессии переживают рестарт; аудит-лог.

### P5.2. Роли и права (S)
- **Почему:** `barista` — отраслевая роль; `permissions.ts` знает только owner/manager/barista.
- **Как:** `owner`, `manager`, `operator`; вертикаль может отображать «бариста»; права на аудио/экспорт/настройки; миграция токенов.
- **Приёмка:** матрица прав в тестах; operator не видит чужие сайты/аудио без разрешения.

### P5.3. VPN/tunnel вместо публикации порта (S/M)
- **Почему:** `HOST` по умолчанию `127.0.0.1`; публиковать API с PIN в интернет нельзя.
- **Как:** **РЕШЕНИЕ** — WireGuard/Tailscale; `scripts/remote.sh` (генерация конфигурации/инструкции), ACL; приложение остаётся на localhost; TLS-терминация на прокси; никакого Cloudflare Tunnel для видео/аудио.
- **Приёмка:** с телефона через VPN открывается Studio; порт 8000 не доступен из интернета; проверка `ss`/firewall.

### P5.4. Live и архив удалённо (M)
- **Почему:** MJPEG тяжёл для мобильной сети; go2rtc уже используется для камер.
- **Как:** оставить MJPEG как fallback; для live использовать WebRTC/HLS из go2rtc (внешний проект, не менять); `sources` добавить `webrtc_url`/`hls_url`; UI выбирает транспорт.
- **Приёмка:** задержка/трафик на мобильной сети; fallback; нет облака.

### P5.5. Mobile/PWA (S)
- **Почему:** владелец хочет с телефона.
- **Как:** `manifest.webmanifest`, service worker (Vite), адаптив уже есть; push — self-hosted ntfy/Gotify или локальные уведомления; без внешнего FCM по умолчанию.
- **Приёмка:** установка на iOS/Android; live/архив/алерты; offline-заглушка.

### P5.6. Аудит и retention (S)
- **Почему:** доступ к аудио/видео должен быть отслеживаем.
- **Как:** `audit_log(actor, action, entity, entity_id, at, ip, meta)`; запись login, export, delete, audio view; retention job удаляет по политике; legal hold.
- **Приёмка:** экспорт/удаление/просмотр аудио попадают в лог; retention не трогает hold.

### P5.7. Мультисайт (M)
- **Почему:** `site_id` есть в части таблиц (`videos`, `events`, `receipts`), но не везде.
- **Как:** единый `site_id` в новых таблицах; фильтры API; роли по сайтам; UI selector; миграция существующих.
- **Приёмка:** два сайта не видят данные друг друга; тест.

---

## 11. Phase 6 — вертикаль F&B/retail (M)

### P6.1. Вынести legacy из ядра (M, = P0.11)
- **Почему:** `routes.ts` содержит `/receipts`, `/reconciliations`, `/shifts`, `/alerts`, `/pos/import`; `auth.ts` — `barista`; это нарушает `AGENTS.md`.
- **Как:** `packages/vertical-retail` + `apps/api/src/verticals/retail/routes.ts`; ядро не импортирует; старые таблицы остаются, доступ через адаптер; тесты перенести.
- **Приёмка:** `apps/api/src/routes.ts` не содержит retail-строк; сборка/тесты; старые данные читаются.

### P6.2. Каталог, POS, рецепты (M)
- **Почему:** «что взял» и «из каких соусов» — вертикальные понятия; ядро должно остаться универсальным.
- **Как:** `catalog_items`, `recipes`, `recipe_components`, `pos_transactions`; адаптер `PosAdapter` (CSV из `pos_import.ts` как первый); связь `object_events.catalog_id` ↔ `pos_transactions`; API `/api/v1/vertical/retail/...`.
- **Приёмка:** чек ↔ событие объекта; рецепт ↔ компоненты; тест на CSV.

### P6.3. Соусы/ингредиенты (L, зависит от P1.5)
- **Почему:** без кастомного детектора и overhead-камеры ответ невозможен.
- **Как:** классы в `object_catalog`; `recipe_components`; детектор из P1.5; правило «компонент использован» по zone+object event; ручная коррекция.
- **Приёмка:** на тестовой станции компонент определяется; точность измерена; иначе статус «не поддерживается при текущей камере».

### P6.4. Смены и scorecards (M)
- **Почему:** `shifts` legacy уже есть; нужен вертикальный слой, не ядро.
- **Как:** `staff_scorecards` на `activity_windows`/`transcripts`/`object_events`; правила: приветствие, upsell, телефон, простой; без биометрии.
- **Приёмка:** отчёт по смене с цитатами/клипами; ручная оценка.

---

## 12. Порядок, зависимости, объём

### 12.1. Критический путь

1. **Phase 0** (остатки P0.7–P0.12) — безопасность и целостность.
2. **Phase 1.1–1.3** — объекты и имущество; это фундамент для «что взял».
3. **Phase 2.1–2.3** — действия; зависит от P1.
4. **Phase 3.1–3.5** — аудио; зависит от P0 (auth/retention) и зон.
5. **Phase 4.1–4.4** — NLE; зависит от стабильных контрактов событий/транскриптов.
6. **Phase 5** — можно начинать после P0.7 параллельно; VPN не блокирует код.
7. **Phase 6** — после P1/P3; иначе нечего связывать.

### 12.2. Объём

| Фаза | Объём | Что блокирует |
|---|---|---|
| Phase 0 остатки | S | нет |
| Phase 1.1–1.3 | M | модель EfficientDet, тестовое видео |
| Phase 1.4–1.5 | M/L | bbox-разметка, камера, данные |
| Phase 2 | M | P1, размеченные клипы |
| Phase 3 | L | микрофон, согласие, веса ASR |
| Phase 4 | L | стабильные события/транскрипты |
| Phase 5 | M | VPN/инфраструктура, TLS |
| Phase 6 | M | P1/P3, POS API |

### 12.3. Что делаем параллельно

- P5.1/P5.3 (auth/VPN) — сразу после P0.7, не ждёт объектов.
- P3.4 (privacy/consent) — до включения аудио.
- P4.2 (proxies) — можно начать на существующих видео, не ждёт объектов.
- P0.11 (legacy isolation) — можно делать отдельной веткой, не блокирует P1.

---

## 13. Приёмка и тесты

### 13.1. По фазам

- **P0:** сценарии R1–R7 из `experiments/audit/repro.mjs`; auth 401/200; dataset 409; zone restart; clip hash.
- **P1:** pytest `test_objects.py`; `interaction_engine.test.ts`; API `assets.test.ts`; тестовое видео; mAP на bbox-наборе; клип-доказательство.
- **P2:** `activity.test.ts` на синтетических последовательностях; precision/recall на размеченных клипах; phone false positives.
- **P3:** `test_audio_protocol.py`; `test_transcribe.py` на коротком WAV; WER/CER/RTF; DER; триггер; retention.
- **P4:** `timeline.test.ts` (валидация, ffmpeg args); e2e Playwright: импорт → таймлайн → экспорт; SHA-256.
- **P5:** auth rate limit; VPN smoke; PWA; audit log; mobile viewport.
- **P6:** retail API tests; CSV POS; recipe/catalog; изоляция ядра.

### 13.2. Базовые проверки после каждого инкремента

```bash
npm run build
npm test
.venv/bin/python -m pytest tools/python/tests
./scripts/check.sh
```

Правило: ни один пункт не считается сделанным без теста, который ловит регрессию; для UI — фактический экран, не только сборка.

---

## 14. Риски и как их снимаем

1. **Соусы на 640×360 неразличимы.** Не обещаем; P1.5 требует overhead-камеру 1080p/4K и датасет. Альтернатива — barcode/RFID/весы.
2. **Аудио и закон.** Consent/notice, режимы off/trigger-only, retention, доступ; без этого P3 не включаем.
3. **Диаризация и шум.** Музыка/посуда/перекрытие; E5; ручная коррекция; роли по зоне, не по голосу.
4. **Object ID switches.** IoU-only; P1.7; не строить обвинения на одном событии.
5. **Нагрузка.** Pose+hands+objects+audio на одном Mac; `OBJECT_EVERY_N`, разрешение, GPU; замеры до включения 15 fps.
6. **SQLite/очередь.** `JobRunner` — один исполнитель (`jobs.ts`); ASR/рендер могут блокировать; вынести в отдельные очереди/процессы при необходимости.
7. **NLE scope creep.** Ограничить P4; VFX/цвет — отдельный продукт.
8. **Legacy.** Не удалять таблицы/данные; миграция и адаптеры.
9. **Безопасность remote.** Только VPN, не публичный порт; rate limit/аудит.

---

## 15. Что не входит

- Распознавание лиц, биометрическая идентификация, voiceprint.
- Облачный inference, загрузка видео/аудио/транскриптов наружу.
- Скрытая запись звука; 24/7 запись без clip/retention.
- Premiere-класс: VFX, цветокоррекция, сложные переходы, collaborative editing.
- Docker/Cloudflare для inference; Python HTTP-сервер.
- Удаление кофейных таблиц без миграции данных.

---

## 16. Definition of Done

Система считается реализованной, когда на тестовом стенде (2 камеры + 1 микрофон):

1. Событие «сотрудник взял объект» фиксируется с зоной, временем, анонимным track и клипом-доказательством.
2. Действия «телефон / готовит / обслуживает / простой» видны в смене с confidence и evidence.
3. Диалог записывается по триггеру, расшифрован, диаризован, привязан к видео; поиск по фразе ведёт на таймкод.
4. Таймлайн собирает фрагменты из архива, добавляет субтитры/аудио, экспортирует MP4 с SHA-256 и манифестом.
5. Владелец с телефона через VPN видит live/архив/события; порт наружу не открыт; аудит доступа пишется.
6. Кофейная/розничная логика — в вертикальном пакете, ядро остаётся доменно-агностичным.
7. Все проверки зелёные; `PRIVACY.md`/`CHANGELOG.md`/документация соответствуют поведению.
