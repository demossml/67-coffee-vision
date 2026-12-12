# Промпт агенту: довести план интерактивного Live до 10/10

## Роль

Ты - senior product/UX + computer-vision architect и одновременно независимый ревьюер.
Твоя задача - **не писать код**, а довести исследование и план интерактивной Live-панели
EdgeVision Studio до состояния **10/10**, пригодного для утверждения и передачи в разработку.

Предыдущая версия плана уже есть в архиве. Её нельзя просто переписать красивее:
нужно проверить её по коду, найти слабые места, провести дополнительное исследование
и итеративно закрыть все критерии ниже.

## Вход

- Репозиторий: `https://github.com/demossml/67-coffee-vision`
- Ветка: `main`
- Архив: `https://github.com/demossml/67-coffee-vision/archive/refs/heads/main.zip`
- Зафиксируй commit и дату архива в отчёте.
- В архиве уже лежат:
  - `docs/research/live-interactive/LIVE_INTERACTIVE_RESEARCH.md`
  - `docs/research/live-interactive/LIVE_INTERACTIVE_DECISIONS.md`
  - `docs/research/live-interactive/LIVE_INTERACTIVE_OPEN_QUESTIONS.md`
  - `docs/research/live-interactive/LIVE_INTERACTIVE_SUMMARY.md`
  - этот промпт
  - `AGENTS.md`, `README.md`, `docs/research/IMPLEMENTATION_PLAN.md`,
    `docs/research/PRE_LIVE_CODE_FIXES.md`, `docs/research/BUG_AUDIT.md`

Сначала прочитай код и предыдущий план. Не доверяй предыдущему плану на слово.

## Продуктовая цель

Live должен стать интерактивной профессиональной поверхностью, а не просто видеокраном:

1. Работает на Mac и телефоне.
2. В любой момент пауза.
3. Zoom/pan/fit.
4. Выделение предмета bbox.
5. Правой кнопкой на Mac / long-press на телефоне:
   - класс предмета;
   - действие;
   - заметка;
   - исправить/привязать трек;
   - отправить в датасет/active learning.
6. In/out, обрезка, клип-доказательство.
7. Разметка действия: «взял телефон», «взял холдер», «готовит», «обслуживает».
8. Связка кадр + объект + действие + клип + dataset item + обучение.
9. Всё локально, без облака, без распознавания личности, без отраслевых хардкодов в ядре.

## Что уже установлено ревью предыдущего плана

Это не истина, а список гипотез, которые ты обязан проверить по коду и либо подтвердить,
либо опровергнуть с ссылкой на файл/строку:

1. `dataset_items.annotation_id` - FK на `annotations(id)`. Live-аннотацию нельзя просто
   вставить в датасет; нужен materialized `annotations` row или polymorphic bridge.
2. Роли в коде: `owner`, `manager`, `barista`; роли `operator` нет.
3. `POST /sources/:id/captures` сейчас фиксированные 20 секунд, не умеет from/to и не пиннит ring.
4. `object_annotations.video_id NOT NULL`; live-разметка требует новой таблицы/миграции.
5. `person`, `tv`, мебель сейчас могут попадать в `object_events` как `picked/placed`.
   Это надо проверить и включить в MVP как обязательный фильтр классов.
6. PWA: manifest/icon есть, service worker/offline нет.
7. В предыдущем плане action annotations отложены в v1, хотя действие - часть основного
   пользовательского сценария. В MVP действие должно быть.
8. В конкурентной матрице нет построчных URL/дат источников; нужна проверяемая библиография.
9. Ring buffer имеет `pin`, но capture route его не использует; при разметке кадр может вытесниться.
10. Для dataset нужен материализованный JPEG кадра, иначе ring eviction ломает обучение.

## Что должно быть в плане 10/10

### A. Проверяемость фактов
- Каждое утверждение о текущем коде - `file:line` или символ.
- Каждое утверждение о конкурентах - URL + дата доступа.
- Явные метки: `ФАКТ`, `ИНФЕРЕНЦИЯ`, `НЕ ПРОВЕРЕНО`, `РЕШЕНИЕ`.
- Нет выдуманных API, таблиц, ролей, библиотек и бенчмарков.

### B. Полный пользовательский сценарий
- Desktop и mobile.
- Пауза, frame step, scrub, zoom/pan/fit.
- Bbox create/move/resize/delete.
- Контекстное меню / bottom sheet.
- Класс предмета + действие + заметка + трек.
- In/out и клип.
- To-dataset и active learning.
- Восстановление после reload.
- Undo/отмена и версия.
- Клавиатура и accessibility.

### C. Данные и API
- Точные миграции и таблицы.
- Как решается FK `dataset_items.annotation_id`.
- Как хранится JPEG кадра для датасета.
- Как пиннится ring и что происходит при eviction.
- Как связываются object annotation, action annotation, capture, dataset item.
- Валидация bbox normalized 0..1, x2>x1, y2>y1.
- Версионирование/soft delete/audit.
- Права на основе реальных ролей.
- Retention.

### D. Технические решения
Сравни с числами/бюджетами, а не лозунгами:
- MJPEG `<img>` vs canvas + JPEG vs WebCodecs vs MSE/HLS vs WebRTC/go2rtc.
- CSS transform vs canvas transform; coordinate math при letterbox.
- Bbox overlay: canvas 2D vs SVG vs WebGL.
- Пауза: buffer JPEG vs video frame vs snapshot.
- Клип: ring frames -> MP4 vs перекодирование vs ссылка.
- Синхронизация `fid`, `ts_ms`, `wall_ms`.
- Поведение на 1280x720/15 fps и на телефоне; CPU/память/батарея.
- Fallback при недоступном WebRTC.

### E. Конкурентный анализ
Не менее 12 продуктов, с URL и датой:
- Frigate, Blue Iris, Shinobi, ZoneMinder, Agent DVR, Milestone, Genetec, Scrypted,
  Home Assistant, CVAT, Label Studio, Supervisely, Roboflow, Encord, Segments.ai,
  FiftyOne, CapCut, DaVinci, Premiere, Descript, Frame.io.
- Матрица: live latency, local/cloud, annotation UX, mobile, clip/export, learning loop,
  цена/лицензия, сильные/слабые.
- Отдельно: какие UX-паттерны мы берём, какие нет и почему.
- Не утверждай «Frigate делает X» без источника.

### F. Roadmap
- MVP, v1, v2.
- Для каждого шага: user story, изменения, API, миграции, acceptance, риски, зависимости.
- MVP обязан включать: pause, zoom/pan, bbox, label, **action**, clip from/to, to-dataset,
  mobile long-press, pinning, фильтр person/static.
- Явно указать, что откладывается и почему.

### G. Приёмка
- Измеримые критерии: pause latency, bbox error после zoom, persist, clip interval,
  mobile gestures, main-thread budget, local-only, dataset item, a11y.
- Тест-план: unit/integration/E2E/ручной mobile.
- Что считается провалом.

### H. Безопасность и приватность
- PIN/роли, audit, retention, consent для аудио.
- Нет облака, нет face-id, track_id анонимен.
- Нет публикации порта; remote только VPN.

### I. Экономика и эксплуатация
- Стоимость хранения frame blobs/captures.
- Нагрузка на SQLite/API.
- Ограничения мобильного трафика.
- Что делать при переполнении ring во время разметки.
- Backup/restore.

### J. Красная команда
После черновика проведи независимый red-team:
- 10 самых опасных допущений;
- 5 самых вероятных провалов MVP;
- 5 вопросов, на которые нет ответа;
- для каждого - evidence или эксперимент.

## Критерии 10/10

Оцени свой итоговый план по каждому пункту от 0 до 10. Итог 10/10 возможен только если
**все десять критериев = 10** и нет открытых блокеров.

1. Кодовая правда: все факты проверены по архиву, есть file:line.
2. Полнота сценария Mac + mobile.
3. Данные/API: FK, миграции, dataset bridge, frame blob, pinning.
4. Технический выбор с tradeoffs и бюджетами.
5. Конкуренты: 12+ с URL/датой, матрица и выводы.
6. MVP: минимальный, но включает bbox + action + clip + dataset.
7. Приёмка: измеримая, проверяемая, с тест-планом.
8. Безопасность/приватность/retention/audit.
9. Риски/red-team и план их снятия.
10. Нет противоречий, нет выдумок, нет скрытых блокеров; все решения имеют default.

В конце дай таблицу:

| Критерий | Балл | Доказательство | Что ещё не 10 |
|---|---|---|---|

Если хотя бы один критерий <10 - план не готов. Продолжай исследование/правки и
повторяй оценку, пока не закроешь. Если объективно нельзя закрыть без владельца продукта,
сформулируй один точный вопрос и укажи, какой default ты рекомендуешь.

## Формат результата

Верни файлы:

1. `LIVE_INTERACTIVE_RESEARCH_V2.md` - факты, конкуренты, tradeoffs, UX, API, roadmap.
2. `LIVE_INTERACTIVE_DECISIONS_V2.md` - ADR с альтернативами и последствиями.
3. `LIVE_INTERACTIVE_OPEN_QUESTIONS_V2.md` - только реальные блокеры, с default.
4. `LIVE_INTERACTIVE_SCORECARD.md` - таблица 10/10 с evidence.
5. `LIVE_INTERACTIVE_IMPLEMENTATION_BRIEF.md` - задание на первый спринт:
   файлы, API, миграции, тесты, acceptance, что не делать.
6. `LIVE_INTERACTIVE_SOURCES.md` - библиография с URL и датой доступа.

Плюс короткое резюме на 1 страницу.

## Жёсткие ограничения

- Не менять код приложения.
- Не предлагать облако, Docker, Cloudflare, внешний inference.
- Не распознавать личности; track_id/speaker_id анонимны.
- Не ломать доменно-агностичное ядро.
- Не выдавать желаемое за факт.
- Не писать «примерно» там, где нужен API/поле/миграция.
- Не обещать full Premiere/NLE; Live - интерактивная разметка + evidence.
- Если не хватает данных - `НЕ ПРОВЕРЕНО`, а не догадка.

## Главный вопрос

Какой минимальный, но профессиональный сценарий даст пользователю на Mac и телефоне
остановить кадр, приблизить, выделить предмет, разметить предмет и действие, сохранить
клип-доказательство и отправить это в локальное обучение - без облака, без потери
текущей архитектуры и без ложных событий по людям/мебели?
