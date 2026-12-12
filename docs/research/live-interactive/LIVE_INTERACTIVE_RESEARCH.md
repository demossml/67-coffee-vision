# LIVE_INTERACTIVE_RESEARCH.md

**Репозиторий:** https://github.com/demossml/67-coffee-vision  
**Ветка:** main  
**Архив / commit (из ZIP-листинга):** `b50d7f24d633a1b047b78759fbc352fe83f18052`  
**Дата файлов в архиве:** 2026-12-12  
**Исследование:** 2026-12-12  
**Ограничение:** код не изменялся; выводы только по прочитанным файлам и публичным источникам.

---

## 1. Факты о текущем коде (со ссылками)

### 1.1 Live UI (`apps/web/src/pages/Live.tsx`)

- Поток: `<img>` с `src = api.streamUrl(selected)` (MJPEG) либо при паузе `api.bufferFrameUrl(selected, effectiveFid)` (строки ~159–165).
- Пауза: локальный state `paused` + `fid`; при паузе берётся `latestFid` и подменяется `src` на кадр из буфера (строки 91–95, 180–193).
- Scrub: `<input type="range">` по `oldestFid…latestFid` (строки 197–208); при изменении — `setPaused(true)` и `setFid`.
- Маркер: `api.createMarker(selected, { fid, kind: "point" })` (строки 96–98, 209–215).
- Клип: `api.createCapture(selected, 20)` — фиксированные 20 с (строки 99, 217–223).
- Нет: canvas, zoom/pan, bbox-рисования, context menu, long-press, in/out маркеров, привязки bbox → dataset, списка классов на Live, frame step, playback speed.
- Дополнительно на странице: interactions history, Mirage (локальный VLM), story, настройки MediaPipe (pose/hands ranges).

### 1.2 API клиента (`apps/web/src/lib/api.ts`)

- `bufferFrameUrl(sourceId, fid)` → `/api/v1/sources/${id}/buffer/frame/${fid}` (~675–676).
- `liveInfo` → buffer frames/seconds + `latest_fid` (~708).
- `createMarker`, `createCapture` (~711–717).
- Object annotations: только `GET/POST /api/v1/videos/${videoId}/object-annotations` с `frame_ms` + `bbox` (~575–580). **Нет live/source-scoped endpoint.**
- Temporal annotations: `/videos/:id/annotations` (start_ms/end_ms), не bbox.

### 1.3 Ring buffer (`apps/api/src/ringbuffer.ts`)

- `RingFrame`: `{ fid, ts_ms, wall_ms, jpeg, meta? }` (строки 2–8).
- `push` с вытеснением по `maxMs` и `maxBytes`; pin от `wall_ms` с TTL (строки 29–64).
- `get(fid)`, `range(fromMs, toMs)`, `latest()`, `stats()` (строки 66–88).
- `allocateRingMb(totalMb, cameras)` — минимум 32 МБ на камеру (строки 92–97).

### 1.4 Live bridge (`apps/api/src/live.ts`)

- Python worker → JPEG + `#META#` / FrameMeta; `RingBuffer` на камеру.
- ObjectTracker + InteractionEngine + ActivityEngine (по плану и PRE_LIVE; objects зависят от воркера).
- Статус: fps, inference_ms, people, frame_age_ms и т.д.

### 1.5 Routes (фрагменты `apps/api/src/routes.ts`)

- `GET /sources/:id/buffer/frame/:fid` (~913).
- `GET /sources/:id/buffer/meta` (~922).
- `POST /sources/:id/markers` (~975) — пишет в `markers` (fid, kind, note…).
- `POST /sources/:id/captures` (~1001): `live.bridge(id).ring.range(now - seconds*1000, now)` → `encodeJpegFrames` → MP4 + meta.json + `insertCapture`.
- Object annotations: только video_id path (~846–852).
- Annotations (temporal): video_id (~1225+).

### 1.6 Схема БД (миграции + `db.ts`)

| Таблица | Ключевые поля | Назначение |
|--------|---------------|------------|
| `captures` (011) | camera_id, t0_ms/t1_ms, fps, frame_count, mp4_key, meta_key | Live-клипы из ring |
| `markers` (011) | camera_id, ts_ms, fid, kind, class_id, track_id, note, capture_id | Точки/интервалы |
| `overlays` (011) | owner_kind/id, geometry_json, style_json, ts/from/to, track_id | Геометрия поверх |
| `object_annotations` (016) | **video_id**, frame_ms, class_id, bbox_json, track_id, source, status | BBox только для video |
| `object_events` (016) | camera_id, object_track_id, catalog_id, type, … | События объектов |
| `object_catalog` (016) | name, sku, kind | Каталог предметов |
| `activity_windows` (017) | camera_id, track_id, type, started_ms/ended_ms, evidence_key | Действия (готовит и т.п.) |
| `annotations` (001) | video_id, class_id, start_ms/end_ms, status, version, supersedes_id | Временные интервалы |
| `annotation_history` (001) | annotation_id, action, before/after_json | Версии |
| `datasets` / `dataset_items` (001) | annotation_id → split | Обучение (сейчас на temporal annotations) |
| `timeline_items` / projects (019) | NLE-граф | Доказательные нарезки |

**Разрыв:** live object annotation (source_id + fid + bbox) **не существует** в API/БД; есть только video-scoped `object_annotations`.

### 1.7 Shared (`packages/shared/src/index.ts`)

- `FrameMetaV2`: fid, ts_ms, wall_ms, tracks/objects с `bbox: [x1,y1,x2,y2]` normalized 0..1 (~181, 195+).
- DEFAULTS: `emit_fps: 15`, `process_width/height: 640×360`, `ring_seconds: 90`, `ring_max_mb: 256`.
- Active learning thresholds, classes — domain-agnostic.

### 1.8 Python (`tools/python/stream_worker.py`, `protocol.py`)

- Протокол: length-prefixed JPEG + JSON header (v1/v2 clean/burned).
- MediaPipe Pose/Hands; objects — по PRE_LIVE/IMPLEMENTATION_PLAN подключались, но UI Live objects/activity не показывает (`Live.tsx` — только interactions/Mirage/story).
- Нет HTTP на Python.

### 1.9 Документированные ограничения (research)

- `IMPLEMENTATION_PLAN.md`: «UI bbox-разметки» в «Не готово»; NLE — evidence editor, не Premiere.
- `PRE_LIVE_CODE_FIXES.md`: «bbox-разметка есть в API, но не в UI»; Live не показывает objects/activity.
- `BUG_AUDIT.md` / hardening: Hands/Objects были проблемными; PIN закрыт; FK ok.

**Итог факта:** Live = MJPEG `<img>` + pause на ring frame + marker + fixed-length capture. Нет interactive stage, нет live bbox API, нет связи bbox→dataset item, нет mobile gestures, нет zoom/pan.

---

## 2. Конкурентная матрица (≥10 продуктов)

Источники: официальные docs/сайты и обзоры на дату исследования (2026-12). Факты отделены от выводов.

| Продукт | Тип | Локальность | Annotation / review UX | Mobile | Latency (live) | Модели / AL | Цена / лицензия | Сильные | Слабые (для нашей цели) |
|---------|-----|-------------|------------------------|--------|----------------|-------------|-----------------|---------|-------------------------|
| **Frigate** | Local NVR + AI | Да (Docker/HA) | Live zoom/pinch; debug bbox overlay; Frigate+ annotation (tight boxes, shortcuts w/d/s/tab); object lifecycle | Да (responsive) | MSE preferred, WebRTC; smart streaming | Local TF/OpenVINO/Coral; Frigate+ cloud optional | Open-source; + subscription | Лучший local live + detect; pinch zoom | Annotation offline/Frigate+, не live-разметка действий; person-centric |
| **Blue Iris** | Windows NVR | Да | Motion zones, bookmarks, timeline, overlays | App | Зависит от codec | YOLO/TF plugins | Платный | Зрелый review | Windows-only; нет CV annotation pipeline |
| **Shinobi** | NVR | Да | Modern UI, plugins, PTZ track | Web | WebSocket/HLS/MJPEG | Plugin TF/YOLO | Free personal / commercial | API, multi-server | Annotation не first-class; dev pace |
| **ZoneMinder** | NVR | Да | Event-centric, zones | Web (dated) | MJPEG/ZMS | External YOLO | GPL | Масштаб, зрелость | UX устарел; нет bbox-labeling UX |
| **Agent DVR** | Cross-platform NVR | Да | Event bookmarks, forensic playback | Apps | — | Built-in AI options | Free + paid | Кросс-платформа | Annotation depth ниже CV-tools |
| **Milestone XProtect** | Enterprise VMS | On-prem/cloud | Professional client, smart search | Apps | Low (enterprise) | Partners | Enterprise $ | Масштаб, права | Дорого; не dataset/AL |
| **Genetec** | Enterprise VMS | Hybrid | Security Center | Apps | Low | Partners | Enterprise | Security/audit | Не CV labeling |
| **Scrypted** | Camera platform | Local | Home automation focus | HA/mobile | WebRTC via plugins | — | Open + paid | Home UX | Не annotation studio |
| **CVAT** | Annotation | Self-host | Video frame-by-frame, tracks, SAM | Limited | N/A (offline) | Model-assisted | MIT / paid cloud | Лучший open video annotation | Не live monitoring |
| **Label Studio** | Annotation | Self-host | Configurable UI, multi-modal | Browser | N/A | ML backend | Apache / paid | Гибкость | Video heavy → CVAT лучше |
| **Supervisely** | Annotation platform | Cloud + on-prem | Video tracking, apps | Browser | N/A | Strong model assist | Community / paid | 3D/video ecosystem | Тяжелее для pure local |
| **Roboflow** | Dataset→deploy | Cloud-first | Fast detect labeling | Browser | N/A | End-to-end | Free tier / paid | Скорость до модели | Облако; не live VMS |
| **Encord / Segments / FiftyOne** | Annotation / dataset | Cloud / hybrid | Video, QA, active learning | Browser | N/A | Strong AL | Paid | QA + AL | Не локальный live |
| **CapCut / Premiere / DaVinci / Descript / Frame.io / Runway** | Editors | Local/cloud | Timeline, proxies, collab | Mobile (CapCut) | N/A | Generative (Runway) | Freemium–pro | Проф. монтаж | Не monitoring + CV labels; CPU тяжёлый |
| **Home Assistant / Nest / Ring** | UX patterns only | Mixed | Live + history, simple markers | Excellent mobile | WebRTC/MJPEG | Cloud AI (Nest/Ring) | — | Mobile gestures, battery | Не annotation; cloud identity risk |

**Выводы (не факты источников):**
- Для **live + local + zoom** ближайший паттерн — Frigate single-camera view (pinch/scroll zoom, stream selector, debug bbox).
- Для **профессиональной bbox/track разметки** — CVAT/Label Studio/Supervisely; их нельзя «встроить» целиком, но паттерны shortcuts, tight boxes, track propagation полезны.
- Enterprise VMS дают audit/rights, но не dataset→train loop.
- Полноценный NLE (Premiere-класс) избыточен и конфликтует с мобильным/CPU бюджетом; IMPLEMENTATION_PLAN уже ограничил NLE evidence-редактором.

Источники (выборка):  
Frigate Live docs, Frigate+ annotating, GitHub frigate-nvr; Blue Iris / Shinobi / ZoneMinder / Agent DVR reviews 2024–2026; CVAT/Label Studio/Supervisely comparison pages 2025–2026; go2rtc latency articles.

---

## 3. Технические варианты и tradeoffs

### 3.1 Транспорт live

| Вариант | Latency | CPU/батарея | Zoom/pan | Pause frame-accurate | Мобильный | Рекомендация |
|---------|---------|-------------|----------|----------------------|-----------|--------------|
| **MJPEG `<img>` (сейчас)** | 0.5–2 с | Высокий трафик | Сложно (CSS transform) | Да (buffer JPEG) | Работает везде | **Оставить как baseline + CSS transform stage** |
| Canvas + drawImage(JPEG) | Как MJPEG | Декод на CPU | Отлично | Да | Ок | **MVP overlay/selection** |
| WebCodecs VideoDecoder | Ниже при H264 | Эффективнее | Отлично | Зависит от GOP | Safari/iOS осторожно | v2 |
| MSE / HLS | 1–5+ с | Средний | Средне | Нет (segment) | Ок | Не для interactive pause |
| WebRTC (go2rtc) | <1 с | Низкий при H264 | Нужен video element + canvas overlay | Сложнее (snapshot API) | Отлично при UDP | **Параллельный путь v1+**, не замена ring |

**Рекомендация:** не ломать MJPEG+ring. Добавить `LiveStage` (container + transform) поверх `<img>` или canvas, который рисует последний JPEG. WebRTC — опциональный low-latency preview, pause всё равно через ring JPEG по fid.

### 3.2 Overlay / selection

- **Canvas 2D:** проще hit-test bbox, resize handles; один layer для detections + drafts.
- **SVG:** удобнее DOM hit-test, хуже при 30+ boxes + zoom.
- **WebGL:** overkill для 1280×720 / 15 fps.

Координаты: хранить **normalized 0..1** (как `FrameMetaV2.bbox` и `object_annotations.bbox_json`). При zoom/pan: `screen → normalized` через inverse of `scale + translate` + letterbox (object-contain).

### 3.3 Pause

- Текущий: pause → `bufferFrameUrl(fid)` — **frame-accurate** относительно ring.
- Не нужен video element для pause; scrub уже есть.
- Frame step: ±1 по fid (API уже отдаёт любой fid в буфере).

### 3.4 Selection: bbox vs mask

- **BBox only для MVP/v1:** соответствует существующему `object_annotations`, COCO/YOLO export, низкой стоимости на телефоне.
- Mask (SAM / MediaPipe Image Segmenter): только если обосновано (мелкие предметы, окклюзии); локальный SAM тяжёлый для phone; отложить на v2 с opt-in.

### 3.5 Клип из live

- **Текущий путь:** ring JPEG → `encodeJpegFrames` → MP4 — сохранять.
- Расширить: `POST /captures` с `{ from_fid | from_ms, to_fid | to_ms, pin: true }`; pin ring на время encode (уже есть `RingBuffer.pin`).
- Не перекодировать повторно без нужды; meta.json уже содержит fid/ts/wall/meta per frame.

### 3.6 Время

- Канон: `wall_ms` для интервалов и captures; `fid` для точного кадра; `ts_ms` источника — для синхронизации multi-cam позже.
- Action annotation: start/end wall_ms + optional track_id/object_annotation_id + capture_id.

### 3.7 Хранение и export

- Новые/расширенные таблицы (см. §4) в SQLite; history через существующий паттерн `annotation_history` / audit (023).
- Export: COCO (images + annotations) / YOLO txt из object_annotations + linked frame JPEGs (из capture meta или snapshot store).
- Dataset bridge: dataset_items сейчас FK на `annotations(id)` — расширить polymorphic source или отдельную таблицу `dataset_item_refs`.

### 3.8 Ограничения 1280×720 / 15 fps / mobile

- Process size default 640×360; stream quality настраивается.
- На телефоне: не держать полный ring в UI; запрашивать frame by fid; throttle overlay redraw; prefer CSS transform over per-frame canvas clear при live.
- Батарея: pause останавливает `<img>` MJPEG (меняется src); live — один поток.

---

## 4. Модель данных и API (минимальные изменения)

### 4.1 Принципы

- Не ломать video-scoped `object_annotations` и temporal `annotations`.
- Live-разметка — либо расширение с nullable `video_id` + `source_id`/`camera_id` + `fid`, либо новая таблица `live_object_annotations` с мостом в dataset.
- Рекомендация: **новая таблица** `live_annotations` (object + action kinds) + link table к captures/datasets, чтобы не смешивать video_id NOT NULL constraint.

### 4.2 Предлагаемые сущности

```text
live_object_annotation
  id, site_id, camera_id, fid, wall_ms, ts_ms,
  bbox_json [x1,y1,x2,y2] norm,
  class_id | catalog_id, track_id?,
  label_text?, note?,
  source: human|model|mirage,
  status: draft|confirmed|rejected,
  version, supersedes_id?,
  capture_id?, frame_blob_key?,
  created_by, created_at

live_action_annotation
  id, site_id, camera_id,
  start_wall_ms, end_wall_ms, start_fid?, end_fid?,
  action_class_id, track_id?, object_annotation_id?,
  note?, capture_id?,
  status, version, supersedes_id?,
  created_by, created_at

annotation_link (optional)
  from_kind, from_id, to_kind, to_id  -- object↔action↔capture↔dataset_item
```

- Версионирование: copy-on-write + `supersedes_id` (как у `annotations`).
- Active learning queue: переиспользовать novelty/uncertainty + status=draft/uncertain; endpoint `GET /active-learning/queue?source=live`.
- Retention: policy на live_annotations и frame snapshots (как captures).
- Audit: писать в существующий audit (миграция 023) при confirm/reject/export.

### 4.3 API (добавить, не ломая)

```
POST   /api/v1/sources/:id/live-annotations/objects
GET    /api/v1/sources/:id/live-annotations?from_ms&to_ms&fid&status
PATCH  /api/v1/live-annotations/:id
DELETE /api/v1/live-annotations/:id
POST   /api/v1/sources/:id/live-annotations/actions
POST   /api/v1/sources/:id/captures          # body: from_ms/to_ms | from_fid/to_fid, link_annotation_ids[]
POST   /api/v1/live-annotations/:id/to-dataset  { dataset_id, split? }
POST   /api/v1/sources/:id/buffer/pin         { from_ms, ttl_ms }  # optional explicit
```

BBox всегда normalized; сервер валидирует 0..1 и x2>x1.

### 4.4 Dataset bridge

- При `to-dataset`: материализовать JPEG кадра (из ring если ещё есть, иначе из capture meta / сохранённого frame_blob) + COCO entry; создать/привязать item.
- Не требовать video_id.

---

## 5. UX: flows и wireframes

### 5.1 Desktop primary flow

1. Live смотрит MJPEG.  
2. Space / кнопка → Pause (фиксирует fid, показывает buffer JPEG).  
3. Wheel → zoom toward cursor; drag → pan; double-click / Fit → reset.  
4. Drag на кадре → draft bbox; handles resize/move; Del → delete.  
5. RMB / hotkey L → context: класс (catalog + action_classes), «исправить трек», заметка, «в датасет», «создать клип ±N с».  
6. I / O → mark in/out; «Клип» собирает [in,out] или default window.  
7. Action palette: «взял / поставил / готовит / обслуживает / телефон / другое» → создаёт live_action_annotation, опционально линкует selected object + capture.

### 5.2 Mobile

- Tap = select detection или ничего.  
- Long-press = context sheet (крупные кнопки).  
- Pinch = zoom; two-finger pan.  
- Bottom bar: Pause | In | Out | Clip | Label | Fit.  
- Portrait: stage сверху, tools снизу; landscape: tools side sheet.  
- Экономия: при background — не держать MJPEG; resume по visibility.

### 5.3 ASCII wireframe (desktop)

```
┌──────────────────────────────────────────────────────────────┐
│ Live · Cam 1 [connected]          [Mirage] [Story] [Settings]│
├──────────────────────────────────────────────┬───────────────┤
│                                              │ Classes       │
│   ┌──────────────────────────────────────┐   │ • cup         │
│   │                                      │   │ • phone       │
│   │     [zoomable stage + bbox layer]    │   │ • holder      │
│   │        ┌────┐                        │   │ Actions       │
│   │        │obj │  ← selected            │   │ [готовит]     │
│   │        └────┘                        │   │ [обслуживает] │
│   │                                      │   │ [телефон]     │
│   └──────────────────────────────────────┘   │               │
│  [<] [Play/Pause] ────●──────── [>]  [1x]    │ Notes         │
│  Buffer 72f · 48s   fid 1204                 │ [..........]  │
│  [Marker] [In] [Out] [Clip] [To dataset]     │ [Save]        │
└──────────────────────────────────────────────┴───────────────┘
```

### 5.4 Mermaid — сущность после разметки

```mermaid
flowchart LR
  Frame[fid + wall_ms + JPEG] --> ObjAnn[live_object_annotation]
  Frame --> ActAnn[live_action_annotation]
  ObjAnn --> Link[annotation_link]
  ActAnn --> Link
  Link --> Cap[capture MP4+meta]
  Link --> DS[dataset_item]
  DS --> Train[train_baseline job]
```

### 5.5 Accessibility

- Полная клавиатура: Space pause, arrows frame step, +/- zoom, H help, 1–9 class hotkeys.  
- Focus rings на handles; ARIA labels на stage («видео, пауза, масштаб 150%»).  
- Контраст bbox/label ≥ WCAG AA на тёмном видео (обводка + подложка).

---

## 6. Архитектура компонентов

| Компонент | Ответственность | Файлы (ориентир) |
|-----------|-----------------|------------------|
| `LiveStage` | img/canvas, zoom/pan/fit, letterbox math | `apps/web/src/components/live/LiveStage.tsx` |
| `OverlayLayer` | model tracks/objects (read-only) | same / `OverlayLayer.tsx` |
| `SelectionLayer` | draft/confirmed bboxes, handles, hit-test | `SelectionLayer.tsx` |
| `LabelMenu` | desktop context + mobile sheet | `LabelMenu.tsx` |
| `ClipTrimmer` | in/out, preview range, create capture | `ClipTrimmer.tsx` |
| `AnnotationStore` | react-query + optimistic local | hooks + `api.ts` |
| `DatasetBridge` | to-dataset mutation | `api.ts` + routes |
| API live-annotations | CRUD + capture link | `routes.ts`, `db.ts`, migration `026_live_annotations.sql` |

Не трогать domain-agnostic ядро: классы из settings/catalog; никаких «кофейных» hardcoded labels в Live.

---

## 7. Roadmap

### MVP (первый спринт) — «Pause → Zoom → BBox → Label → Clip»

**Цель:** один профессиональный путь на Mac и телефоне без облака.  
**User story:** «На паузе я приближаю предмет, обвожу, выбираю класс, сохраняю клип 10 с и отправляю в датасет».

Изменения:
- `LiveStage` + CSS/canvas zoom-pan-fit.
- Draft bbox + save → `POST .../live-annotations/objects`.
- Context menu / bottom sheet с catalog + action_classes.
- Capture с произвольным from–to (fid или ms) + link annotation ids.
- Mobile: pinch/long-press/bottom bar.
- Миграция + API live_object_annotation.

Acceptance:
- Pause показывает стабильный кадр ≤300 ms после клика.
- BBox после zoom/pan совпадает с визуалом (ошибка <1% стороны кадра).
- Reload страницы → аннотация на том же fid восстанавливается.
- Клип содержит запрошенный интервал (±1 frame).
- Нет внешних HTTP на inference.
- Работает в portrait iOS Safari и desktop Chrome/Safari.

Риски: letterbox math; ring eviction во время annotate → pin на open draft; touch vs wheel conflicts.

**Отложить в MVP:** masks, track correction UI, full NLE, WebRTC, multi-cam sync, speaker.

### v1

- Action annotations (intervals) + link to object + capture.  
- Active-learning queue из live drafts/uncertain.  
- Export COCO/YOLO.  
- Hotkeys, versioning/undo (supersedes).  
- Overlay model proposals (click-to-accept).  
- Optional go2rtc WebRTC preview.

### v2

- Light mask tools (local).  
- Track ID reassign / merge.  
- Proxy timeline для длинных captures.  
- Audit roles finer; retention policies UI.  
- Multi-camera wall_ms align (если понадобится).

---

## 8. Приёмка (измеримая)

| Критерий | Метрика |
|----------|---------|
| Пауза | Кадр на экране ≤300 ms; fid стабилен при повторном open |
| Координаты | max\|norm_error\| ≤ 0.01 после zoom 4× и pan |
| Persist | GET после POST и после full reload возвращает ту же bbox/class |
| Клип | t1−t0 в meta ≈ запрошенному; frame_count ≥ 2 |
| Mobile | Long-press открывает sheet; pinch zoom; tools ≥44px hit target |
| Ресурсы | На 15 fps 640×360: UI main thread < 16 ms p95 при overlay ≤20 boxes (замер performance.now) |
| Локальность | Network panel: только origin API; нет cloud inference |
| Person false | Object events с label person не попадают в catalog picks без явного class map (policy) |
| Dataset | Item появляется в dataset; train job видит новый sample |
| A11y | Клавиатурный цикл pause→draw→label→save без мыши |

---

## 9. Главный ответ (минимальный профессиональный сценарий)

**Оставить MJPEG + ring buffer.** Поверх — `LiveStage` с zoom/pan (CSS transform или canvas). Пауза = показ buffer JPEG по fid. На паузе (и опционально на live proposals) — bbox selection в normalized координатах. Контекстное меню / mobile sheet: класс из catalog + action class, заметка, to-dataset, clip. Клип — расширение существующего `POST /captures` с интервалом и links. Данные — новая live_annotation схема + bridge в datasets, без ломки video annotations. Всё локально, track_id анонимен, ядро domain-agnostic.

Этого достаточно, чтобы «остановить → приблизить → выделить → разметить → клип → обучение» одинаково на Mac и телефоне, с опорой на уже существующие RingBuffer, captures, markers, object_catalog, datasets и active-learning настройки.
