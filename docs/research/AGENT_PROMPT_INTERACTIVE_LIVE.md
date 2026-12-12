# Задание агенту: исследование и план интерактивной Live-панели

## Роль

Ты - senior product/UX + computer-vision architect. Твоя задача - **не писать код**, а провести
исследование и составить конкретный план превращения текущей Live-панели EdgeVision Studio
в интерактивный профессиональный видеоредактор/разметчик для локального мониторинга.

Ты работаешь по архиву репозитория. Сначала прочитай код, потом делай выводы.
Не придумывай функции, которых нет в коде, без пометки "предложение".

## Вход

- Репозиторий: `https://github.com/demossml/67-coffee-vision`
- Ветка: `main`
- Архив: `https://github.com/demossml/67-coffee-vision/archive/refs/heads/main.zip`
- Перед началом зафиксируй commit/дату архива.
- Обязательно прочитай:
  - `AGENTS.md`
  - `README.md`
  - `docs/research/IMPLEMENTATION_PLAN.md`
  - `docs/research/PRE_LIVE_CODE_FIXES.md`
  - `docs/research/BUG_AUDIT.md`
  - `apps/web/src/pages/Live.tsx`
  - `apps/web/src/lib/api.ts`
  - `apps/api/src/live.ts`
  - `apps/api/src/ringbuffer.ts`
  - `apps/api/src/routes.ts`
  - `apps/api/src/db.ts`
  - `apps/api/migrations/*.sql`
  - `packages/shared/src/index.ts`
  - `tools/python/stream_worker.py`
  - `tools/python/protocol.py`

## Продуктовая цель

Live сейчас - это MJPEG-экран с паузой, буфером, маркерами, захватом клипа и Mirage.
Нужно превратить его в **интерактивную рабочую поверхность**, пригодную для обучения модели
и разбора смены:

1. Смотреть live на Mac и телефоне.
2. В любой момент поставить паузу.
3. Приблизить/отдалить кадр, панорамировать.
4. Выделить предмет (bbox; маска - только если обосновано).
5. Правой кнопкой на Mac / long-press на телефоне открыть меню:
   - что это за предмет;
   - класс/каталог;
   - действие;
   - исправить трек;
   - добавить заметку;
   - отправить в датасет/active learning.
6. Выделить временной интервал: in/out, обрезать, сохранить клип-доказательство.
7. Пометить действие: "взял телефон", "взял холдер", "готовит", "обслуживает".
8. Связать объект, действие, клип и кадр в одну сущность, чтобы это попало в обучение и отчёт.
9. Всё локально, без облака, без распознавания личности.

## Что уже есть (проверь в коде)

- React + Vite + Tailwind + shadcn, Hono + node:sqlite, Python MediaPipe workers.
- `Live.tsx`: MJPEG `<img>`, пауза, buffer frame URL, маркеры, capture клипа, Mirage, story.
- `RingBuffer`, `FrameMetaV2`, `/sources/:id/buffer/frame/:fid`, `/sources/:id/buffer/meta`.
- `markers`, `captures`, `overlays`, `annotations`, `object_annotations`, `datasets`, `activity_windows`,
  `object_events`, `audio_sessions`, `timeline_items`.
- `POST /sources/:id/captures` - сборка MP4 из ring buffer.
- `object_annotations` API есть только для `video_id` + `frame_ms` + bbox; UI для live-разметки нет.
- `annotations` - временные интервалы, не bbox.
- Активное обучение, датасеты, обучение baseline, реестр моделей - есть.
- Известные ограничения: person/static objects сейчас могут попадать в object events; bbox-UI нет;
  Live не canvas; нет zoom/pan; нет мобильных жестов; нет live-annotation API; нет связи
  "bbox на кадре -> dataset item"; NLE не завершён.

## Что должно быть в плане

### 1. UX и взаимодействие

- Desktop:
  - пауза/play, frame step, scrub, скорость;
  - zoom колесом/трекпадом, pan, fit;
  - выделение bbox мышью, resize/move, удаление;
  - контекстное меню правой кнопкой;
  - hotkeys;
  - список классов и каталога;
  - in/out и создание клипа.
- Mobile:
  - те же сценарии через tap/long-press/pinch/drag;
  - крупные hit-targets;
  - нижняя панель инструментов;
  - portrait/landscape;
  - экономия батареи/трафика.
- Accessibility: клавиатура, фокус, контраст, подписи.

### 2. Данные и API

Спроектируй минимальные изменения:
- live object annotation (source_id + fid + bbox + label + track_id + frame_ref);
- action annotation (source_id + start/end + action + track/object + note);
- evidence clip (capture_id/clip_id + link to annotation/event);
- dataset item из live-разметки;
- active-learning queue;
- версионирование и отмену;
- права/аудит;
- retention.

Сверь с текущими таблицами и миграциями. Не ломай существующие контракты.

### 3. Технические варианты

Сравни и порекомендуй:
- MJPEG `<img>` vs `<canvas>` + JPEG vs WebCodecs vs MSE/HLS vs WebRTC (go2rtc).
- overlay: canvas 2D, SVG, WebGL; координатные преобразования при zoom/pan.
- pause: последний кадр, ring frame, видео-элемент; frame-accurate vs approximate.
- selection: bbox vs mask (SAM/MediaPipe); стоимость на Mac/телефоне.
- клип из live: ring frames -> MP4 (как сейчас) vs перекодирование vs ссылка на capture.
- синхронизация времени: `ts_ms`, `wall_ms`, fid, буфер, аудио.
- хранение аннотаций: SQLite; экспорт COCO/YOLO.
- офлайн/локально; без облачных API.
- ограничения 1280×720/15 fps и мобильного декодирования.

### 4. Конкурентный анализ

Сравни не менее 10 продуктов/инструментов, с ссылками и датой:
- live VMS: Frigate, Blue Iris, Shinobi, ZoneMinder, Agent DVR, Milestone XProtect, Genetec, Scrypted;
- annotation: CVAT, Label Studio, Supervisely, Roboflow, Encord, Segments.ai, FiftyOne;
- editors: CapCut, Premiere, DaVinci Resolve, Descript, Frame.io, Runway;
- mobile UX/стриминг: Home Assistant, Scrypted, Nest, Ring (только UX-паттерны, не копировать закрытые функции).

Для каждого: сильные/слабые стороны, локальность, цена/лицензия, annotation UX, mobile,
latency, интеграция с моделями. Отдели **факты из источников** от **выводов**.

### 5. Архитектура и roadmap

- Компоненты: `LiveStage`, overlay layer, selection layer, label menu, clip trimmer,
  annotation store, dataset bridge, active learning.
- Какие файлы менять/добавлять, какие API, какие миграции.
- Пошаговый roadmap: MVP -> v1 -> v2.
- Для каждого шага: цель, user story, изменения, acceptance criteria, риски.
- Первый спринт: что делаем сразу, что откладываем.

### 6. Приёмка

Определи измеримые критерии:
- пауза и появление кадра;
- точность координат bbox после zoom/pan;
- сохранение и перезагрузка аннотации;
- клип содержит нужный интервал;
- мобильный сценарий;
- latency/CPU/память;
- отсутствие облачных вызовов;
- отсутствие ложных `person picked`;
- экспорт в датасет и обучение.

## Формат ответа

1. `LIVE_INTERACTIVE_RESEARCH.md`:
   - факты о текущем коде со ссылками на файлы;
   - конкурентная матрица;
   - варианты и tradeoffs;
   - рекомендация;
   - user flows и wireframes (ASCII/mermaid);
   - модель данных и API;
   - roadmap и acceptance.
2. `LIVE_INTERACTIVE_DECISIONS.md`:
   - 10-15 ADR-подобных решений с альтернативами и причиной.
3. `LIVE_INTERACTIVE_OPEN_QUESTIONS.md`:
   - вопросы, где нужно решение владельца продукта, с рекомендованным default.
4. Короткое резюме на 1 страницу.

## Жёсткие ограничения

- Не менять код в этом задании.
- Не предлагать облако, Docker, Cloudflare, внешний inference.
- Не распознавать личности; track_id/speaker_id анонимны.
- Не ломать доменно-агностичное ядро.
- Не выдавать желаемое за факт.
- Каждое утверждение о текущем коде - со ссылкой на файл/символ.
- Каждое утверждение о конкурентах - со ссылкой на источник.
- Если данных не хватает - писать "не проверено", а не выдумывать.
- Не предлагать тяжёлый видеоредактор без оценки CPU/памяти и мобильного опыта.

## Главный вопрос

Какой минимальный, но профессиональный интерактивный Live-сценарий даст пользователю
останавливать кадр, приближать, выделять предмет, размечать его и действие, сохранять клип
и отправлять это в обучение - одинаково удобно на Mac и телефоне, без облака и без потери
текущей локальной архитектуры?
