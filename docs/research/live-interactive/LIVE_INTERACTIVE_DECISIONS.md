# LIVE_INTERACTIVE_DECISIONS.md

ADR-подобные решения для интерактивного Live.  
Основание: код commit `b50d7f24…` (архив 2026-12-12), `AGENTS.md`, research docs, конкурентный обзор.  
Статус: Proposed (код не менялся).

---

## ADR-001 — Транспорт live остаётся MJPEG + ring JPEG

**Контекст:** Нужны pause frame-accurate, низкая сложность, мобильные браузеры.  
**Решение:** Сохранить текущий MJPEG `<img>` и `buffer/frame/:fid`.  
**Альтернативы:** WebRTC-only; MSE/HLS; WebCodecs primary.  
**Причина:** Ring уже даёт точный кадр (`ringbuffer.ts`); captures собираются из JPEG (`routes.ts` captures). WebRTC улучшает latency preview, но усложняет pause/annotate и зависит от UDP/кодеков.  
**Последствия:** Zoom/pan через transform/canvas поверх JPEG; WebRTC — опциональный v1 preview.

---

## ADR-002 — LiveStage = container + transform, не полноценный video editor

**Контекст:** Нужны zoom/pan/fit без тяжёлого timeline.  
**Решение:** Компонент `LiveStage` с scale/translate, letterbox, fit-to-view.  
**Альтернативы:** Embed video.js / Waveform / full NLE canvas.  
**Причина:** IMPLEMENTATION_PLAN ограничивает NLE evidence-редактором; mobile CPU/батарея.  
**Последствия:** Scrub остаётся range по fid; in/out — лёгкий trimmer, не multi-track.

---

## ADR-003 — Координаты bbox только normalized 0..1

**Контекст:** Разные process_width/stream sizes и zoom.  
**Решение:** API и БД хранят `[x1,y1,x2,y2]` в 0..1 (как `FrameMetaV2` и текущий `bbox_json`).  
**Альтернативы:** Пиксели process size; пиксели display.  
**Причина:** Инвариант при смене resolution и CSS zoom; совпадает с shared.  
**Последствия:** Клиент обязан конвертировать screen↔norm через inverse transform + letterbox.

---

## ADR-004 — Новая таблица live-аннотаций, не ломка video object_annotations

**Контекст:** `object_annotations.video_id` NOT NULL; Live не имеет video_id.  
**Решение:** `live_object_annotation` / `live_action_annotation` (camera_id + fid/wall_ms) + links к capture/dataset.  
**Альтернативы:** Сделать video_id nullable; синтетические video rows на каждый live frame.  
**Причина:** Не ломать существующие контракты и dataset_items FK на annotations.  
**Последствия:** Dataset bridge материализует frame при to-dataset; миграция additive.

---

## ADR-005 — BBox first; masks только opt-in позже

**Контекст:** Предметы (холдер, телефон, чашка) vs сегментация.  
**Решение:** MVP/v1 — axis-aligned bbox only.  
**Альтернативы:** SAM-first; polygon always.  
**Причина:** Соответствует API/YOLO/COCO path; дешёво на телефоне; PRE_LIVE уже bbox API.  
**Последствия:** Маски — v2 при доказанной нужде (окклюзии).

---

## ADR-006 — Pause = buffer frame, не «замороженный MJPEG stream»

**Контекст:** Нужна стабильная разметка.  
**Решение:** Как сейчас: paused → `bufferFrameUrl(fid)`; live → stream URL.  
**Альтернативы:** Canvas snapshot без смены src; MediaStream track pause.  
**Причина:** Уже реализовано и frame-accurate; ring pin защитит от eviction.  
**Последствия:** Frame step = ±fid; при уходе fid из ring — сообщение «кадр истёк».

---

## ADR-007 — Клип = расширение POST /captures, не отдельный encoder pipeline

**Контекст:** Evidence clip из in/out.  
**Решение:** Body `{ from_ms|from_fid, to_ms|to_fid, annotation_ids? }`; тот же `encodeJpegFrames`.  
**Альтернативы:** Всегда 20 с; FFmpeg filter complex; ссылка без перекодирования.  
**Причина:** Код captures уже есть; meta.json уже per-frame.  
**Последствия:** Pin ring на время encode; SHA/manifest сохранить.

---

## ADR-008 — Контекстное меню desktop / long-press sheet mobile

**Контекст:** «Что это / класс / действие / трек / заметка / датасет».  
**Решение:** RMB + hotkey desktop; long-press + bottom sheet mobile; один и тот же action set.  
**Альтернативы:** Только sidebar; только floating toolbar.  
**Причина:** Паттерны CVAT (shortcuts) + mobile VMS (large targets).  
**Последствия:** Классы из object_catalog + action_classes; без hardcoded domain labels.

---

## ADR-009 — Overlay model proposals read-only; human confirm создаёт annotation

**Контекст:** Objects/tracks из worker.  
**Решение:** OverlayLayer показывает model bbox; click/accept → live_object_annotation source=model|human.  
**Альтернативы:** Прямая запись model events как ground truth.  
**Причина:** AGENTS.md: результат модели ≠ факт (detected/uncertain/confirmed/rejected).  
**Последствия:** Статусы обязательны; AL queue из uncertain/draft.

---

## ADR-010 — Active learning и dataset через bridge, не отдельный cloud loop

**Контекст:** Уже есть novelty/uncertainty settings, datasets, train_baseline.  
**Решение:** `POST .../to-dataset` + очередь `source=live`.  
**Альтернативы:** Экспорт только вручную файлами; внешний Label Studio.  
**Причина:** Всё локально; не плодить toolchains.  
**Последствия:** Материализация JPEG; version dataset++.

---

## ADR-011 — Версионирование copy-on-write (supersedes_id)

**Контекст:** Исправление разметки и audit.  
**Решение:** Как у temporal `annotations`: version + supersedes_id + history row.  
**Альтернативы:** In-place update only; full event sourcing.  
**Причина:** Уже есть паттерн в схеме; нужен undo/ответственность.  
**Последствия:** UI «история» опционален в v1; DELETE = soft reject предпочтительнее.

---

## ADR-012 — Не вводить распознавание личности; track_id эфемерен

**Контекст:** Privacy.  
**Решение:** Никаких face-id; track_id/speaker_id только сессионные анонимные.  
**Альтернативы:** Re-ID для «того же сотрудника».  
**Причина:** AGENTS.md жёстко запрещает.  
**Последствия:** «Исправить трек» = локальная перепривязка id в UI/annotation, не глобальный person graph.

---

## ADR-013 — Mobile battery: один поток, pause отключает MJPEG

**Контекст:** Телефон.  
**Решение:** Visibility API / pause останавливает stream src; overlay throttle.  
**Альтернативы:** Всегда WebRTC; native app.  
**Причина:** PWA уже есть; native — вне scope.  
**Последствия:** Hit targets ≥44px; tools bottom bar.

---

## ADR-014 — Права и audit на существующих PIN/roles + audit table

**Контекст:** Кто разметил и отправил в train.  
**Решение:** created_by из сессии; запись в audit (023) на confirm/export.  
**Альтернативы:** Отдельная ACL на каждую камеру.  
**Причина:** Минимальные изменения; PIN уже закрывает API.  
**Последствия:** v2 — finer roles если понадобится multi-user.

---

## ADR-015 — Domain-agnostic labels only

**Контекст:** Кофейные термины в промпте vs ядро.  
**Решение:** UI показывает object_catalog + action_classes из БД/settings; примеры в copy («взял телефон») — только как user-configurable presets, не код.  
**Альтернативы:** Hardcode coffee actions в Live.  
**Причина:** AGENTS.md: не добавлять отраслевую логику в ядро.  
**Последствия:** Вертикаль — отдельный пакет/пресеты позже.
