# BUG_AUDIT — EdgeVision Studio (checkout 0.5.0)

Дата: 2026-12-11. Метки: **ФАКТ** (код или замер), **ИНФЕРЕНЦИЯ**, **НЕ ПРОВЕРЕНО**.
Продуктовый код не менялся. Воспроизведения: `experiments/audit/repro.mjs` (только `:memory:` и tmp-файлы; запуск: `npm run build && OWNER_PIN=1234 node experiments/audit/repro.mjs`).
Окружение замеров: Linux (облачный контейнер), Node 22.23.5, ffmpeg 6.1.1, без моделей MediaPipe и без камеры. Рабочий инстанс и `data/studio.db` не затрагивались.

**Статус после hardening (2026-12-11):** F-01, F-05, F-07, F-13 закрыты; F-02 и F-06 закрыты в коде (нужен прогон с камерой/моделями); F-08 закрыт частично (timing-safe PIN, без rate limit); F-12 закрыт для cooldown/merge. Остальные находки открыты. Подробности — в `CHANGELOG.md`.

## TL;DR

- P0 один: `/stream`, `/api/start`, `/api/stop`, `/api/status` доступны без PIN (замер R5).
- Главное для продукта: Hands, Objects, Interactions и Face в Live **не работают**, хотя задокументированы (H1–H3).
- Настройки в UI и API разъехались, `.env` не загружается (H4, H5).
- Три утверждения из ревью владельца и два моих первичных вывода **не подтвердились измерением** (раздел «Журнал поправок»). Это важно: выводы по FK и гистерезису в чернике были неверны.

## Журнал поправок (что перепроверено и изменилось)

| Утверждение | Источник | Результат проверки |
|---|---|---|
| «FK выключены (нигде не включён PRAGMA)» | мой первый отчёт | **Неверно.** `PRAGMA foreign_keys` на переоткрытом файле = 1 (R1). |
| «На существующей БД pragma не выполняется → FK выключены» | ревью владельца | **Не воспроизводится** (R1: `file_reopen: 1`). Скорее всего, умолчание `node:sqlite` (`DatabaseSync(':memory:')` → 1, измерено). Риск остаётся как зависимость от умолчания рантайма (см. F-13). |
| «`hysteresis_in/out` не работают вообще» | ревью владельца | **Неверно для зон.** Гистерезис реализован в `live.ts:286-310` (`handleZones`) и читает `config.settings.hysteresisIn/Out` на каждом вызове, то есть применяется без рестарта. Мёртвы только `EventGate.shouldEnter/shouldExit/update` и поля `minConfidence/confidentThreshold` (F-12). |
| «Настройки `cooldown`/`merge` не применяются без рестарта» | мой первый отчёт | **Верно для `cooldown`/`merge`**: `gate` создаётся один раз (`index.ts:25-34`), `gate.update` нигде не вызывается. `dwell` и `debounce` читаются из `config.settings` на каждом событии (`index.ts:72,88`) и применяются сразу. Гистерезис — см. выше. |
| «Хвост клипа обрезается» | ревью владельца | **Не воспроизведён** (R7): клип длиннее запрошенного, начало сдвигается назад на ключевой кадр. Хвост цел. |
| «`hand_landmarker.task` отсутствует» | мой первый отчёт | Это окружение: файл в `.gitignore`. См. раздел «Environment vs code». |

## Environment vs code (не дефекты кода)

| Симптом | Причина |
|---|---|
| `api.test.ts:612` падает, 98/99 | В моей копии `models/` пуста (`models/*.task` в `.gitignore`, `.gitignore:19`). У владельца 99/99. |
| `@edgevision/shared` не резолвится в тестах | Не собран `packages/shared/dist`; нужен `npm run build`. |
| Сборка `apps/web` падает на rollup | Нет нативного optional-пакета под платформу (баг npm); лечится `rm -rf node_modules && npm ci`. |
| `setup.sh` не скачал модели у меня | Хост `storage.googleapis.com` закрыт сетевой политикой песочницы. Из-за этого E1 здесь не измерен. |

## Гипотезы H1–H14: итоговые вердикты

| # | Вердикт | Находка |
|---|---|---|
| H1 | Подтверждено | F-02 |
| H2 | Подтверждено | F-03 |
| H3 | Подтверждено | F-04 |
| H4 | Подтверждено | F-05 |
| H5 | Подтверждено | F-06 |
| H6 | Подтверждено | F-11 |
| H7 | Подтверждено | F-01, F-08 |
| H8 | **Опровергнуто** в части orphan; найден другой дефект | F-07 |
| H9 | Подтверждено по коду | F-09 |
| H10 | Частично | F-10; обработка ошибок ffmpeg `[НЕ ПРОВЕРЕНО]` |
| H11 | Утечка опровергнута; сплит — design choice; найден дефект метрики | F-14 |
| H12 | `[НЕ ПРОВЕРЕНО]` | Активное обучение не разбирал |
| H13 | Подтверждено | Аудио в коде отсутствует (поиск по `whisper/vad/asr/diariz/microphone/audio` пуст) |
| H14 | Подтверждено | `HOST=127.0.0.1`, только PIN, tunnel/PWA/push нет |

## Находки

Формат: id · severity · evidence · repro · expected/actual · impact · fix · regression test.

### F-01 · P0 · Эндпоинты без авторизации
- **Evidence:** middleware только на `/api/v1/*` (`app.ts:71`); `/api/status`, `/api/start`, `/api/stop`, `/stream` объявлены после (`app.ts:89-105`).
- **Repro:** `repro.mjs` R5 (PIN включён, `OWNER_PIN` задан).
- **Expected/actual:** ожидается 401; фактически `/api/v1/system` → 401, `/api/status` → 200, `/api/stop` → 200 (воркер остановлен, `stop_calls: 1`), `/api/start` → 200, `/stream` без проверки (MJPEG live).
- **Impact:** любой, кто достаёт порт, смотрит live и останавливает камеру. При удалённом доступе это прямая утечка.
- **Fix:** закрыть `/api/*` и `/stream` одним middleware, оставить публичными только `/api/v1/health` и логин; удалить legacy-роуты или перенести под `/api/v1`.
- **Regression test:** тест с включённым PIN: все четыре пути без cookie → 401.

### F-02 · P1 · Hands в Live не включаются (H1)
- **Evidence:** `stream_worker.py:52` требует `HANDS_ENABLED=1`; ни `live.ts` (`start()` 140-157, `workerEnv()` 312-322), ни `.env.example`, ни `run.sh` её не задают. Дополнительно имена `HAND_MIN_*` не совпадают: `live.ts:152-154` против `stream_worker.py:57-59` (`*_CONFIDENCE`). Результат рук не рисуется: `draw_hand` импортирован (`stream_worker.py:20`) и не вызывается.
- **Repro:** `grep -n HANDS_ENABLED -r apps tools scripts .env.example`.
- **Impact:** `num_hands` и пороги рук в Settings ни на что не влияют; `header.hands` пустой; взаимодействия мертвы (F-03).
- **Fix:** выставлять `HANDS_ENABLED` из `settings` (по `DEFAULTS.hands_enabled`), привести имена переменных к одному виду, вызвать `draw_hand` под флагом `hand_overlay`.
- **Regression test:** pytest: воркер с `HANDS_ENABLED=1` создаёт детектор (с подменой `HandDetector`); vitest: `env` воркера содержит нужные ключи.

### F-03 · P1 · Objects/Interactions мертвы (H2)
- **Evidence:** `stream_worker.py:48-49` объявляет `objects_every`, `last_objects`, дальше они не используются; заголовок кадра (`stream_worker.py:~205-218`) не содержит `objects`. Потребитель — `live.ts:373`. `setup.sh:29-30` скачивает `efficientdet_lite0.tflite`, ни один код его не загружает.
- **Impact:** `ObjectTracker`, `InteractionEngine`, таблица `interaction_events`, `/interactions*` в live не получают данных. Для имущественной аналитики — нулевой результат.
- **Fix (минимум):** решить судьбу: либо реализовать детектор объектов в воркере (ТЗ — в `TECH_RADAR`), либо убрать мёртвый путь и скачивание модели.
- **Regression test:** интеграционный: подать кадр с известным объектом, ожидать `header.objects` непустой.

### F-04 · P2 · Face — декларация (H3)
- **Evidence:** `stream_worker.py:20` импорт `FaceDetector`; ни одного вызова; в `config.ts`/`schemas.ts` нет `face_*`; `SETTING_RANGES`/`DEFAULTS` их содержат (`shared/src/index.ts:50-54, 120-125`).
- **Impact:** README/AGENTS обещают Face Landmarker. С учётом политики «без идентификации» возможно, что удалить честнее, чем реализовывать.
- **Fix:** принять решение (удалить заявление или реализовать), не оставлять промежуточного состояния.

### F-05 · P1 · `.env` не загружается (H4)
- **Evidence:** `config.ts` читает только `process.env`; в зависимостях нет `dotenv`; `run.sh:17-19` запускает `node apps/api/dist/index.js` без `--env-file`.
- **Repro:** `grep -rn "dotenv\|env-file" apps scripts package.json` → пусто.
- **Impact:** `CAMERA1_URL`, `ANALYSIS_FPS`, `MIRAGE_ENABLED`, `OWNER_PIN` из `.env` игнорируются; PIN в `.env` не включит защиту. `.env.example` вводит в заблуждение.
- **Fix:** `node --env-file-if-exists=.env` в `run.sh` и `npm start` (Node ≥ 22) или `process.loadEnvFile()` в начале `index.ts`.
- **Regression test:** запуск с `.env` во временной папке; `Config.port` равен значению из файла.

### F-06 · P1 · Контракт настроек разъехался (H5)
- **Evidence:** `shared/src/index.ts:19-69` против `schemas.ts:8-33`; `settingsPayload().limits` строится из всех `SETTING_RANGES` (`routes.ts:115-117`).
- **Repro:** R3. Максимумы из `limits` (30 fps, 1920×1080, JPEG 30, 6 поз) все отклоняются Zod (400, схема `.strict()`).
- **Дополнение (по ревью, подтверждено R3):** `limits` содержит 22 ключа, которых нет ни в PATCH, ни в `settingsPayload` (`emit_fps`, `ring_*`, `pose_num_poses`, `hand_num_hands`, `face_*`, `tracker_*`, `novelty_*`, `skeleton_thickness`, `point_radius`, `review_*`, `active_learning_batch`, `uncertainty_threshold`, `pose_min_*`). Ключи для поз/рук называются `pose_num_poses`/`hand_num_hands`, а PATCH ждёт `num_poses`/`num_hands`.
- **Impact:** ползунки Settings предлагают недопустимые значения; README описывает несуществующие ключи.
- **Fix:** один источник правды: Zod-схема собирается из `SETTING_RANGES`; переименовать ключи в единый словарь.
- **Regression test:** property-тест: для каждого ключа `limits` граничные значения проходят PATCH.

### F-07 · P1 · Удаление аннотации молча меняет датасет
- **Evidence:** `db.ts:211-215` (`DELETE FROM dataset_items WHERE annotation_id=?`).
- **Repro:** R2: `dataset_items` 1 → 0 после `deleteAnnotation`.
- **Impact:** уже собранный датасет и связанные эксперименты нельзя воспроизвести; метрики не соответствуют текущим данным.
- **Fix:** запретить удаление аннотации, входящей в датасет, либо ввести иммутабельный снимок датасета (копия идентификаторов и самих меток в `dataset_items`).
- **Regression test:** удалить аннотацию из датасета → 409.
- **Заметка:** H8 в части orphan-ссылок опровергнут (`deleteVideo` блокируется при наличии аннотаций, `db.ts:130-139`; FK включены, R1).

### F-08 · P2 · PIN-сессии и перебор
- **Evidence:** `auth.ts:6` — секрет случайный на процесс, сессии умирают при рестарте; `auth.ts:23` — `value === pin`, не constant-time; перебора нет.
- **Repro:** R6: 200 неверных PIN подряд, статус остаётся 401 (никаких 429 и блокировок).
- **Impact:** 4-значный PIN подбирается; при удалённом доступе — критично (повышается до P1 после появления удалённого доступа).
- **Fix:** `timingSafeEqual`, лимит попыток на IP/устройство с растущей задержкой, `AUTH_SECRET` из конфигурации, срок и отзыв сессий.

### F-09 · P1 · Состояние зон в памяти (H9)
- **Evidence:** `live.ts:286-310` (`zoneInside/zoneEnter/zoneExit`), `index.ts:24` (`lastZoneEnter`). Доказательство по чтению кода; динамического прогона нет (**НЕ ПРОВЕРЕНО** на камере).
- **Impact (ИНФЕРЕНЦИЯ):** рестарт API или воркера теряет состояние: человек, уже стоящий в зоне, получает новый `zone_enter` без закрытия предыдущего; `zone_exit` без входа пишется с `duration_ms = null` (`index.ts:78-85`); `zone_dwell` создаётся только при выходе (`index.ts:88-95`), поэтому долгое присутствие не видно до ухода.
- **Fix:** хранить открытые «сессии» зон в БД (`zone_sessions`: started_ms, closed_ms), закрывать осиротевшие при старте; `dwell` — по таймеру.
- **Regression test:** симуляция: вход → рестарт `WorkerPool` → выход; ожидаем одну сессию с корректной длительностью.

### F-10 · P2 · Окно клипа
- **Evidence:** `clips.ts:15-40` (`-ss` перед `-i`, `-c copy`).
- **Repro:** R7 (`ffmpeg 6.1.1`, ключевой кадр каждые 10 с, запрос 12–17 с): первый кадр клипа бит-в-бит равен кадру исходника на 10-й секунде; длительность клипа 7.08 с вместо 5.
- **Impact:** клип начинается раньше запрошенного (до длины GOP) и длиннее; событие целиком попадает, но «доказательство» неточное. Для доказательной цепочки нужны точные границы и хеш/манифест (их нет).
- **Fix:** перекодирование коротких клипов или `-ss` после `-i` для точности; манифест с SHA-256 и параметрами; фактические границы записывать в БД.
- **Оговорка:** поведение зависит от версии ffmpeg и GOP камеры; на ваших камерах `[НЕ ПРОВЕРЕНО]`. Ошибки/пустые клипы (`execFile`, timeout 60 с) — обработка в `handlers.ts` не проверена.

### F-11 · P2 · Кофейный legacy в ядре (H6)
- **Evidence:** маршруты `/shifts`, `/alerts`, `/receipts`, `/reconciliations`, `/pos/import` (`routes.ts:1238-1470`), миграции 006–008, роль `barista` (`auth.ts:5`); страницы `Receipts/Reconciliation/Shifts` есть, в роутере (`App.tsx:172-187`) подключён только `Alerts`.
- **Impact:** нарушение `AGENTS.md` п. 7; живой API и БД без UI.
- **Fix:** вынести в плагин; миграции не откатывать, таблицы не удалять без плана.

### F-12 · P2 · Мёртвый код и частично применяемые настройки событий
- **Evidence:** `EventGate.shouldEnter/shouldExit/update`, `minConfidence`, `confidentThreshold` не используются (`eventgate.ts:9-10, 33-39`); `gate` строится один раз (`index.ts:25-34`), `event_cooldown_ms`/`event_merge_gap_ms` из PATCH сохраняются в БД, но на `gate.accept` не влияют до рестарта.
- **Impact:** `cooldown`/`merge` из Settings не работают; порог `minConfidence` не участвует в статусах `detected/uncertain`.
- **Fix:** вызывать `gate.update(...)` из PATCH; удалить мёртвые методы или подключить.

### F-13 · P3 · Включение FK зависит от умолчания рантайма
- **Evidence:** `001_init.sql:1` задаёт `PRAGMA foreign_keys = ON` только в миграции, при этом на переоткрытом файле FK=1 (R1), что даёт умолчание `node:sqlite` (Node 22.23.5).
- **Impact:** при смене версии Node или драйвера FK могут отключиться.
- **Fix:** явно `conn.exec("PRAGMA foreign_keys=ON")` в конструкторе `Db`.

### F-14 · P2 · Метрика обучения отбрасывает val-классы, неизвестные train
- **Evidence:** `train_baseline.py:77-90` — метки val, которых нет в train, молча отфильтровываются, точность считается по остатку.
- **Impact:** завышенная val_accuracy при редких классах.
- **Fix:** считать и показывать долю отброшенных; помечать метрику как неполную.
- **Design choice (не баг):** `splitByVideo` (`datasets.ts:24-35`) детерминирован: val — первые видео по отсортированному id. Утечки между train и val по кадрам нет (сплит по видео).

### F-15 · P3 · Дрейф версий
`CHANGELOG.md` описывает 0.6.x (Mirage), `package.json` и `/health` — 0.5.0. Чисто процессная проблема.

### F-16 · P3 · Клипы не имеют `pinned`
`pinned` есть только у `captures` (`011_live_director.sql:16`); retention удаляет `clips` по возрасту (`routes.ts:269, 291`). Это пробел политики доказательств (legal hold), а не orphan-баг.

## Что не проверено

- Живое поведение (камера, go2rtc, модели): F-09 и пороги детекции — только по коду.
- E1 не измерен: загрузка моделей заблокирована песочницей. Харнесс для целевого Mac — `experiments/E1/run_e1.sh`.
- H12 (active learning), обработка ошибок ffmpeg, GPU-delegate на macOS.
