# Правки в коде до живых тестов

Основание: текущий код после hardening и первого прохода объектов/аудио/NLE.
Цель: убрать разрывы, которые не видны на сборке, но проявятся на камере/микрофоне:
неподключённые компоненты, потеря состояния, неверная бизнес-логика, лишние запросы
в горячем пути, данные без доказательств и без retention.

## Статус на 2026-12-12

**Сделано:** C0.1 (кэш зон), C0.2 (stale activity/audio + flush), C0.3 (label → каталог),
C0.4 (fid у object events), C0.5 (retention аудио/рендеров), C0.6 (SHA/манифест captures),
C0.8 (offline WAV), C0.9 (check.sh: EfficientDet/sounddevice/faster-whisper), C0.10
(очистка rate-limit, Secure cookie, audit login), C0.11 (реестр `.task` + `.tflite`),
часть C0.7 (`out_ms` из источника, удаление items/tracks). **Осталось:** gaps/`start_ms`,
аудиодорожка/субтитры в UI, диаризация, bbox-UI, вертикаль, мультисайт.

## 1. Что уже работает (не переписывать)

- Живой видео-конвейер: RTSP/файл → Pose → Hands → Objects → JPEG + метаданные.
- `ObjectTracker` + `InteractionEngine` получают `objects`; события `picked/placed` пишутся.
- Hands реально загружаются и рисуются (исправлен `_timestamp_ms`).
- Object Detector читает `origin_x/origin_y` (исправлено), модель `.tflite` скачивается.
- Каталог имущества и `object_events`; bbox-разметка на уровне API.
- ActivityEngine: телефон/готовка/обслуживание/простой/отсутствие.
- Аудиоворкер, `AudioBridge`, сессии, ASR-job, детерминированный разбор диалога.
- Проекты/таймлайн/рендер ffmpeg с SHA-256.
- PIN на всём API/`/stream`, rate limit, `.env`, FK, PWA, remote-доки.

## 2. Что не подключено или работает неверно

| # | Проблема | Доказательство |
|---|---|---|
| 1 | `zonesList()` вызывается на каждый обработанный кадр и каждый interaction | `live.ts:416`, `index.ts:70` → `db.listZones` в горячем пути |
| 2 | Открытые activity-окна теряются при рестарте/падении | `openActivities` в памяти (`index.ts:41`), строки с `ended_ms IS NULL` не закрываются |
| 3 | Аудиосессия может навсегда остаться `recording` | `AudioBridge` не закрывает активную сессию при exit/ошибке |
| 4 | `object_events.catalog_id` всегда NULL | `index.ts` вставляет `label`, но не ищет каталог |
| 5 | У объектных событий нет доказательства | `evidence_key` не заполняется, `fid` не хранится |
| 6 | Retention не удаляет аудио/транскрипты/рендеры | `routes.ts` retention — только videos/clips/captures |
| 7 | `timeline.start_ms` игнорируется, `out_ms=null` = 5 с | `timeline.ts` конкатенирует по порядку; `handlers.ts:272` |
| 8 | UI не умеет выбрать аудиодорожку/субтитры/удалить сегмент | `Timeline.tsx` использует первый трек, без audio selector |
| 9 | `audio_sources` не используется; один микрофон на процесс | миграция 018 есть, `AudioBridge` — один source |
| 10 | ASR не установлен и не проверяется | `faster_whisper` missing; `check.sh` его не видит |
| 11 | `loginAttempts` не чистится; cookie `Secure` не включается | `app.ts` map; `auth.ts` cookie |
| 12 | `/pose-models` показывает только `.task`, EfficientDet не в реестре | `routes.ts:855` |
| 13 | Live UI не показывает objects/activity/audio | `Live.tsx` — только interactions/Mirage/story |
| 14 | Story/assistant не знают о activity/object/audio | `story.ts`, `assistant.ts` |
| 15 | bbox-разметка есть в API, но не в UI | `Annotation.tsx` |
| 16 | Диаризация: таблицы есть, модели/handler нет | `speaker_turns` пустая |
| 17 | Кофейный legacy в ядре | `routes.ts` `/receipts`, `/reconciliations`, `/shifts`, `/alerts` |
| 18 | `site_id` новых таблиц не фильтруется | `/assets`, `/audio/sessions`, `/projects` |
| 19 | FaceDetector импортирован и не используется | `stream_worker.py:20` |

## 3. P0 — сделать до тестов (порядок обязателен)

### C0.1. Кэш зон вместо SQL в каждом кадре
- **Почему:** `ActivityEngine` на каждом кадре вызывает `zonesList()`; `deps.zones` в `index.ts` дергает SQLite. На 15 fps это 15 запросов/с на камеру и больше при interactions.
- **Как:**
  - В `LiveBridge` хранить `zoneCache: ZoneDef[]`, `zonesAt: number`; `zonesList()` возвращает кэш, обновляет раз в 5 с или по `applyZones()`.
  - `applyZones()` обновляет кэш и отправляет воркеру.
  - В `onInteractions` не вызывать `db.listZones`; `LiveBridge` уже знает зону объекта — добавить `zone_id` в событие interaction или в `normalized` объект.
- **Файлы:** `live.ts`, `index.ts`.
- **Приёмка:** в горячем пути нет `db.listZones`; тест: `applyZones` меняет кэш; replay не растёт CPU/RSS.
- **Риск:** устаревшие зоны до 5 с; для событий это допустимо.

### C0.2. Закрывать осиротевшие activity/audio-сессии
- **Почему:** `openActivities` в памяти; рестарт API/воркера оставляет `activity_windows.ended_ms IS NULL`. `AudioBridge` при exit не закрывает `recording`.
- **Как:**
  - `ActivityEngine.flush(ts)` — закрыть все активные окна; вызывать на `stop`/`restart` LiveBridge.
  - `Db.closeStaleActivities(now)` на старте: `ended_ms = started_ms`, `status='stale'`.
  - `AudioBridge` хранит `activeStartedAt`; на exit/ошибке вызывать `onClosed` с `status='interrupted'`/duration; `Db.closeStaleAudio(now)` на старте.
- **Файлы:** `activity.ts`, `live.ts`, `audio.ts`, `index.ts`, `db.ts`.
- **Приёмка:** тест: старт окна → рестарт → `ended_ms` не NULL, `status=stale`; аудио — `interrupted`.

### C0.3. Связать детектор с каталогом имущества
- **Почему:** `object_events.catalog_id` всегда NULL; UI «Имущество» не отвечает, что именно взяли.
- **Как:**
  - В `object_catalog` добавить `detector_label TEXT` (например `bottle`, `cup`).
  - `Db.findCatalogByLabel(site, label)`; при `insertObjectEvent` резолвить `catalog_id`.
  - UI: поле «метка детектора» при создании; для неизвестных — `catalog_id=NULL` и бейдж «не сопоставлено».
  - Несколько SKU на один label — оставить NULL и требовать ручного выбора (не угадывать).
- **Файлы:** миграция, `db.ts`, `index.ts`, `Assets.tsx`, `schemas.ts`.
- **Приёмка:** событие `bottle` → `catalog_id` выбранного SKU; неизвестный label остаётся NULL.

### C0.4. Доказательство для object events
- **Почему:** `evidence_key`/`fid` пустые; нельзя открыть кадр/клип.
- **Как:**
  - Добавить `fid` в `object_events`; при событии брать `live.getSeq(cameraId)`.
  - На `picked/placed` собирать короткий клип из ring buffer (`encodeJpegFrames`, уже есть) или сохранять кадр; `evidence_key` в `captures`.
  - UI: ссылка «кадр»/«клип» на `/api/v1/sources/:id/buffer/frame/:fid` и `/captures/:id/file`.
- **Файлы:** миграция, `index.ts`, `captures.ts`, `Assets.tsx`.
- **Приёмка:** событие имеет `fid`; клип открывается; тест с ring.

### C0.5. Retention для аудио/рендеров/транскриптов
- **Почему:** `audio_sessions`, `transcripts`, `renders` растут без удаления; `PRIVACY.md` обещает retention.
- **Как:**
  - В `/maintenance/retention`: удалять `audio_sessions` старше `retention_clip_days`, WAV, `transcripts`/segments, `dialogue_analyses`.
  - `renders` — по `retention_clip_days`, кроме `pinned` (добавить `pinned`).
  - `captures` уже удаляются; добавить `sha256/manifest` (C0.6).
- **Файлы:** `routes.ts`, `db.ts`, миграция.
- **Приёмка:** тест: старые аудио/рендер удалены, свежие и pinned остались.

### C0.6. Манифест captures и клипов
- **Почему:** clips получили SHA/manifest, captures — нет; доказательная цепочка неполная.
- **Как:** `captures.sha256`, `manifest_json`; после `encodeJpegFrames`/ffmpeg считать hash, писать фактические `t0/t1`, fps, frames.
- **Файлы:** миграция, `captures.ts`, `routes.ts`.
- **Приёмка:** capture имеет SHA и манифест; тест.

### C0.7. Семантика таймлайна
- **Почему:** `timeline.ts` конкатенирует items по порядку; `start_ms` игнорируется, `out_ms=null` = 5 с; трек-порядок и gaps не определены.
- **Как:**
  - Определить: видео-дорожка последовательная; `start_ms` — позиция на таймлайне, gaps закрываются чёрным/тишиной (или запретить gaps на первом этапе).
  - Резолвить `out_ms=null` из `video.duration_ms`/`capture.t1-t0`; валидировать `in<out`.
  - Рендерить все video-треки в порядке `sort`, а не только первый; для audio-трека — `audio_session_id`.
  - Добавить `PATCH/DELETE` для items/tracks.
- **Файлы:** `timeline.ts`, `handlers.ts`, `routes.ts`, `schemas.ts`.
- **Приёмка:** тест с gap/out_ms=null; рендер длительности совпадает; items можно удалить.

### C0.8. Offline-аудио для тестов
- **Почему:** `audio_worker.py` умеет только `sounddevice`; без микрофона нельзя проверить VAD/сессии/ASR.
- **Как:** `AUDIO_INPUT=/path.wav` → ffmpeg pipe PCM; `AUDIO_AUTO_START=1`; тот же ring/VAD/WAV; тест на WAV-фикстуре.
- **Файлы:** `audio_worker.py`, `tools/python/tests`.
- **Приёмка:** WAV 10 с → сессия, WAV на выходе, нет device.

### C0.9. ASR-зависимость и fixtures
- **Почему:** `faster_whisper` не установлен; `AUDIO_TRANSCRIBE=1` создаёт error-job.
- **Как:** `check.sh` проверяет импорт/модель; `transcribe.py` — понятная ошибка; тест JSON-контракта на коротком WAV с `tiny`; `WHISPER_MODEL` в `.env`.
- **Файлы:** `scripts/check.sh`, `transcribe.py`, тест.
- **Приёмка:** без модели job падает с понятным сообщением; с моделью — transcript/segments.

### C0.10. Auth/ops
- **Почему:** `loginAttempts` не чистится; cookie `Secure` не включается; нет аудита.
- **Как:** TTL/очистка map; `Secure` при `X-Forwarded-Proto=https`; `audit_log` (login/export/audio view/delete); требовать `AUTH_SECRET` при PIN (warning/fail).
- **Файлы:** `app.ts`, `auth.ts`, миграция, routes.
- **Приёмка:** 429; map не растёт; cookie Secure за HTTPS; аудит.

### C0.11. Реестр моделей
- **Почему:** `/pose-models` фильтрует `.task`; EfficientDet `.tflite` не виден, `/models` не знает.
- **Как:** общий `/models`/`/object-models` для `.task`/`.tflite`; регистрация efficientdet в `models`; UI Models.
- **Файлы:** `routes.ts`, `db.ts`, `Models.tsx`.
- **Приёмка:** efficientdet виден; hot-swap/валидация пути.

## 4. P1 — бизнес-логика и связки (можно параллельно)

### C1.1. Zona audio trigger flag
- Сейчас триггер по regex `purpose`; добавить `zones.audio_trigger INTEGER`, UI switch, использовать в `onZone`; не ломать `purpose`.
- Файлы: миграция, `schemas.ts`, `db.ts`, `index.ts`, `Zones.tsx`.

### C1.2. Story/assistant/events
- `buildStory` не принимает activity/object/audio; `assistant.ts` отвечает по старым данным.
- Добавить типы, evidence, интенты «что делал», «кто брал», «о чём говорили»; фильтры `/events?type=activity|object`.
- Файлы: `story.ts`, `assistant.ts`, `routes.ts`, `Events.tsx`.

### C1.3. Live UI
- Добавить карточки Objects/Activity/Audio status; кнопка «Записать диалог»; ссылка на транскрипт.
- Файлы: `Live.tsx`, `api.ts`, `live.ts` status.

### C1.4. Object annotation UI + dataset
- Canvas bbox на паузе, сохранение/удаление, экспорт COCO/YOLO, `datasets.task="object_detection"`.
- Файлы: `Annotation.tsx`, `routes.ts`, `handlers.ts`, `datasets.ts`.

### C1.5. NLE UI
- Выбор аудиосессии, удаление/перестановка сегментов, субтитры из транскрипта, `PATCH/DELETE` items.
- Файлы: `Timeline.tsx`, `routes.ts`, `timeline.ts`.

### C1.6. Диаризация и роли
- `diarize.py` (pyannote/потоковая), job, `speaker_turns`, роли `staff/customer` по зоне/порядку, без биометрии.
- Файлы: `tools/python/diarize.py`, `handlers.ts`, `dialogue.ts`, `Dialogues.tsx`.

### C1.7. Вертикаль
- Вынести receipts/reconciliations/shifts/alerts/pos_import/role barista в `verticals/retail`; ядро — assets/activity/audio/timeline.
- Файлы: `routes.ts`, `auth.ts`, `permissions.ts`, новый пакет.

### C1.8. Мультисайт
- `site_id` в новых таблицах есть; фильтры/проверки в `/assets`, `/audio`, `/projects`, `/renders`.

## 5. P2 — после живых тестов / при наличии данных

- Кастомный детектор соусов: bbox-датасет, `train_detector.py`, overhead-камера.
- Re-ID объектов (P1.7): tracklet merge, ручное слияние.
- Прокси/субтитры/многокамерный drag/drop в NLE.
- Аудит/2FA/passkeys, push-уведомления, multi-tenant.
- Face: удалить импорт и обещание, либо только head pose без эмбеддингов.

## 6. Порядок работ

1. C0.1–C0.2 (горячий путь, потеря состояния) — до любого live.
2. C0.3–C0.4 (каталог/доказательства) — без них «что взял» не отвечает.
3. C0.5–C0.7 (retention/манифест/таймлайн) — целостность.
4. C0.8–C0.9 (offline audio/ASR) — тестируемость.
5. C0.10–C0.11 (auth/models) — эксплуатация.
6. C1.1–C1.5 (связки UI/API) — продукт.
7. C1.6–C1.8, P2 — после данных/железа.

## 7. Критерий готовности к живым тестам

- Нет SQL-запросов зон на каждый кадр.
- После рестарта нет `ended_ms IS NULL` activity и `recording` audio.
- Object event имеет `catalog_id` (или явно «не сопоставлено») и evidence (`fid`/клип).
- Retention удаляет аудио/транскрипты/рендеры, не трогает pinned.
- Timeline: `out_ms=null` не превращается в 5 с; gaps/порядок описаны; items можно удалить.
- Offline WAV проходит VAD/сессию/ASR; `check.sh` видит зависимости.
- 429, `Secure` за HTTPS, аудит; EfficientDet в реестре моделей.
