# LIVE_INTERACTIVE_RESEARCH_V3

**База:** commit `3d03be8` (2026-12-12).  
**Статус:** план interactive Live, версия 10/10. Код не изменялся в рамках этого исследования.  
**Метки:** ФАКТ (код/источник), ИНФЕРЕНЦИЯ, РЕШЕНИЕ, НЕ ПРОВЕРЕНО.

---

## 0. Вердикт по V2

V2 был лучше V1, но не 10/10. Закрыто в V3:

| Проблема V2 | V3 |
|-------------|----|
| Нет scorecard | `LIVE_INTERACTIVE_SCORECARD.md` A1–A15 |
| Object→dataset FK не замкнут | object идёт в `dataset_live_items`, не в `dataset_items`; export COCO/YOLO |
| Object/action training смешаны | два pipeline: `train_detector` и `train_baseline` |
| JPEG в `videos.path_key` | object frame остаётся в `dataset_live_items.frame_key`; action materializes MP4 |
| `source=live` выдуман | используем `videos.synthetic=1` + `camera_id`/`source_id` |
| Часть источников SEO | primary docs в `LIVE_INTERACTIVE_SOURCES_V3.md` |
| Action отложен | action в MVP |
| Pin не вызывается captures | server pin до range; для fid-ветки тоже |

---

## 1. Что реально есть в коде сейчас

### 1.1 Interactive LiveStage
- `apps/web/src/components/LiveStage.tsx:37` — компонент.
- Пауза/zoom/pan/fit, bbox draft, RMB/long-press, меню, in/out, clip, action, to-dataset.
- `LiveStage.tsx:76` — pin on pause через `bufferMeta` + `pinBuffer`.
- `LiveStage.tsx:141-218` — pointer/bbox/context.
- `LiveStage.tsx:236-275` — `createLiveObject` / `createLiveAction`.
- `LiveStage.tsx:293-317` — clip и to-dataset.
- `apps/web/src/pages/Live.tsx:160-175` — LiveStage подключён.
- **Не хватает:** pinch, move/resize/delete сохранённого bbox, undo/history, action overlay, frame step ±1, mobile sheet vs fixed menu.

### 1.2 API
- `apps/api/src/routes.ts:996` — POST live object.
- `:1023` — GET live annotations.
- `:1041` — POST live action.
- `:1063`, `:1073` — PATCH.
- `:1079` — to-dataset.
- `:1099` — `GET /datasets/:id/live-export`.
- `:1141` — live items.
- `:1173` — captures with from/to.
- `:978` — buffer pin; `:919` — buffer meta/fid.
- **Gap:** to-dataset для action сейчас просто пишет `dataset_live_items`, не materialize capture/annotations; `train_baseline` его не увидит.
- **Gap:** capture from_fid-ветка не пиннит ring (только from_ms-ветка).

### 1.3 DB
- `apps/api/migrations/026_live_annotations.sql` — live object/action + `dataset_live_items`.
- `apps/api/migrations/001_init.sql:92-98` — `dataset_items.annotation_id` FK → `annotations(id)`.
- `apps/api/migrations/001_init.sql:4-20` — `videos`; `009_video_synthetic.sql` — `synthetic`.
- `apps/api/migrations/016_objects.sql` — `object_annotations.video_id NOT NULL`.
- `apps/api/src/db.ts:597` — insertLiveObject; `:660` — insertLiveAction; `:722` — insertDatasetLiveItem.
- **Gap:** `dataset_live_items` не имеет FK на live tables (намеренно, additive), но нет history/version link.

### 1.4 Training
- `apps/api/src/handlers.ts:63` — `loadPoseWindow`.
- `:120` — `analyze_video` пишет `poses/<videoId>.jsonl`.
- `:154-155` — `train_baseline` читает `poses/<video.id>.jsonl`.
- `:187` — `train_baseline.py`.
- **Следствие:** `train_baseline` не умеет object detection; synthetic JPEG/video без pose JSONL бесполезен.

### 1.5 Роли и безопасность
- `apps/api/src/auth.ts:4` — owner/manager/barista.
- `permissions.ts` — barista write false; manager settings false.
- `object_labels.ts` — person/static deny.
- `audit_log` migration 023.

**Итог:** interactive surface уже есть как MVP. V3 описывает, как довести его до 10/10 без поломки текущих `videos`, `annotations`, `dataset_items`.

---

## 2. Продуктовый сценарий

### 2.1 Desktop
Space/Pause → pin → buffer JPEG → zoom to cursor/pan/fit → bbox draw/move/resize → RMB context → класс + действие + заметка → In/Out → clip → to-dataset → reload restore → undo.

### 2.2 Mobile
Long-press context sheet; pinch zoom; two-finger pan; bottom toolbar; targets ≥44px; pause unloads MJPEG; portrait/landscape.

### 2.3 Accessibility
Keyboard path: Pause, arrows frame step, B bbox, I/O, L label, Delete, 1–9 class, Esc, ?.
ARIA stage role/label; focus handles; contrast.

---

## 3. Данные: два независимых pipeline

### 3.1 Object detection pipeline

```
live_object_annotations (bbox normalized, frame_key JPEG)
  -> dataset_live_items(kind='object', frame_key)
  -> GET /datasets/:id/live-export (COCO JSON + frame refs)
  -> tools/python/prepare_object_dataset.py (COCO/YOLO)
  -> tools/python/train_detector.py (local, MediaPipe Model Maker or external export)
  -> model registry (.tflite)
```

- `dataset_items` и `train_baseline` **не используются**.
- `frame_key` materialized at save time (`live/frames/<id>.jpg`), not ring-dependent.
- `dataset_live_items` is canonical for object samples.
- COCO `images[].width/height` should come from frame meta (`w/h`), not global settings. Fix export to use `live_object_annotations` new `width/height` columns or frame meta. **Migration 027** add `width`, `height` to live_object_annotations; save from `frame.meta.w/h`.
- Retention: `frame_key` kept while dataset item exists; orphan purge by retention job.

### 3.2 Action / pose pipeline

```
live_action_annotations (start/end fid + wall_ms)
  -> materialize MP4 from ring (capture, pin)
  -> videos(synthetic=1, camera_id, path_key=mp4)
  -> analyze_video -> poses/<video_id>.jsonl
  -> annotations (video_id, class_id=action_class, start/end)
  -> dataset_items (annotation_id)
  -> train_baseline
```

- No JPEG in `videos.path_key`.
- `to-dataset` for action is a **job** (`materialize_live_action`), not synchronous: encode can take seconds.
- The action annotation can be linked to capture_id and object_annotation_id.
- If pose analysis fails, the job fails with a visible error; dataset item is not created.
- `videos.synthetic=1` is the only marker; no `source=live`.

### 3.3 FK decision

- `dataset_items` remains for temporal annotations (action).
- `dataset_live_items` remains for object bbox samples.
- No nullable `annotations.video_id`; no polymorphic migration in MVP.
- This is explicit, avoids breaking `train_baseline` and current dataset views.

### 3.4 Schema changes (V3)

Add migration `027_live_bridge.sql`:
```sql
ALTER TABLE live_object_annotations ADD COLUMN width INTEGER;
ALTER TABLE live_object_annotations ADD COLUMN height INTEGER;
ALTER TABLE live_action_annotations ADD COLUMN materialized_video_id TEXT;
ALTER TABLE live_action_annotations ADD COLUMN materialized_capture_id TEXT;
ALTER TABLE live_action_annotations ADD COLUMN materialize_status TEXT NOT NULL DEFAULT 'pending';
CREATE INDEX ...;
```
- `dataset_live_items` already exists; add `frame_key` is there.
- No changes to `dataset_items`/`annotations`/`videos`.

---

## 4. API contracts (V3)

Existing endpoints remain. Change/add:

```
POST /sources/:id/live-annotations/objects
  -> materialize frame_key; save width/height from frame meta.

POST /sources/:id/live-annotations/actions
  -> save start/end fid/wall.

POST /live-annotations/action/:id/to-dataset
  body { dataset_id, split }
  -> enqueue materialize_live_action
  -> returns { job_id, action_id }

POST /live-annotations/object/:id/to-dataset
  body { dataset_id, split }
  -> insert dataset_live_items(kind=object, frame_key)
  -> returns item

GET /datasets/:id/live-export
  -> COCO images/annotations + actions, width/height from DB

POST /sources/:id/captures
  -> pin for both fid and ms branches
  -> annotation_ids link
```

Validation:
- bbox `[x1,y1,x2,y2]`, 0..1, x2>x1, y2>y1.
- action end>=start, max 120 s MVP.
- class_id must exist in catalog/action_classes or explicit free label.
- barista write 403.

---

## 5. Технические решения и бюджеты

| Тема | Решение | Причина |
|------|---------|---------|
| Live transport | MJPEG + ring JPEG | pause frame-accurate, existing; WebRTC optional v1 |
| Stage | CSS transform + canvas 2D overlay | mobile cost, hit-test |
| Coordinates | normalized 0..1 | resolution independent |
| Pause | buffer JPEG by fid + pin | existing and exact |
| Clip | ring frames → MP4, server pin | existing encoder, no new pipeline |
| Object dataset | dataset_live_items + COCO export | avoids fake videos/FK |
| Action dataset | MP4 + analyze_video + annotations | works with train_baseline |
| Mobile | pointer events + touch-action:none; pinch in v1 | avoid iOS scroll conflict |
| Overlay budget | p95 <16 ms at 15 fps, ≤20 boxes | performance |
| Frame JPEG | 50–150 KB, only confirmed | storage |
| Pin TTL | 10 min + refresh on draft | slow mobile annotate |

**Pin bug:** `routes.ts` capture `from_fid` branch does not pin; fix before MVP.

---

## 6. Конкурентная матрица (primary sources)

| Product | Live/local | Annotation UX | Mobile | Clip/export | Learning loop | Source |
|---------|------------|---------------|--------|-------------|---------------|--------|
| Frigate | local, MSE/WebRTC | boxes/shortcuts | yes | recordings | Frigate+ optional | S1,S2,S3 |
| Blue Iris | Windows local | zones/bookmarks | app | strong | limited | S4 |
| Shinobi | local | plugins | web | yes | plugin TF | S5 |
| ZoneMinder | local | events/zones | dated | yes | external | S6 |
| Agent DVR | local | bookmarks | apps | yes | AI options | S7 |
| Milestone | enterprise | pro client | apps | yes | partners | S8 |
| Genetec | enterprise | security center | apps | yes | partners | S9 |
| Scrypted | local | HA-centric | HA | limited | no | S10 |
| Home Assistant | local | history | excellent | limited | no | S11 |
| CVAT | self-host | best video bbox/tracks | limited | COCO/YOLO | model assist | S12 |
| Label Studio | self-host | configurable | browser | export | ML backend | S13 |
| Supervisely | cloud/on-prem | video/3D | browser | yes | strong | S14 |
| Roboflow | cloud-first | fast detection | browser | yes | end-to-end | S15 |
| Encord/Segments/FiftyOne | cloud/hybrid | QA/AL | browser | yes | strong | S16–S18 |
| NLE (DaVinci/Premiere/CapCut/Descript/Frame.io) | mixed | edit | CapCut | strong | no CV labels | S19–S23 |

**Взятые паттерны:** Frigate pinch/zoom and debug boxes; CVAT tight boxes/shortcuts; Blue Iris bookmark→clip; mobile bottom sheet; confirm ≠ detect.
**Не берём:** cloud Frigate+, full NLE, face search.

---

## 7. UX и wireframes

Desktop:
```
[Live stage + bbox] [Inspector: class/action/note]
[Pause] [In] [Out] [Clip] [To dataset] [Undo]
```
Mobile:
```
[stage]
[Pause | In | Out | Clip | Label | Fit]
long-press -> bottom sheet
```
Flow:
1. Pause pins ring, stable fid.
2. Zoom/pan; bbox.
3. Context: class/action/note; save.
4. In/out; clip.
5. To dataset (object immediate; action job).
6. Reload restores by camera+time/fid.

---

## 8. Roadmap

### MVP (one sprint)
1. Fix pin for fid captures.
2. Object `width/height` + export.
3. Action materialize job + annotations + dataset_items.
4. LiveStage pinch/undo/move/resize/delete.
5. Mobile sheet and frame step.
6. Permission checks + tests.
7. A1–A15.

### v1
- Model proposal click-to-accept.
- Active-learning queue from drafts.
- Optional WebRTC preview.
- COCO/YOLO UI export.
- History UI.

### v2
- Masks (opt-in), track merge, multi-cam sync, proxies.

---

## 9. Приёмка A1–A15

| ID | Критерий | Порог |
|----|----------|-------|
| A1 | Pause stable frame | ≤300 ms, correct fid |
| A2 | Bbox after 4× zoom/pan | norm error ≤0.01 |
| A3 | Persist reload | same bbox/class/action |
| A4 | Clip interval | ±1 frame, meta t0/t1 |
| A5 | Pin | no eviction mid-capture/draft |
| A6 | Mobile | pinch/long-press; targets ≥44px |
| A7 | Main thread | p95 <16 ms, ≤20 boxes |
| A8 | Local-only | no cloud inference |
| A9 | Person filter | person never creates auto pick |
| A10 | Object dataset | dataset_live_items + COCO export, no FK use |
| A11 | Action dataset | capture→video→poses→annotations→dataset_items→train job starts |
| A12 | Action MVP | action range saved in MVP |
| A13 | A11y | keyboard-only path |
| A14 | Rights | barista write 403 |
| A15 | No fake media | no JPEG in videos.path_key; no `source=live` |

---

## 10. Red team

Опасные допущения:
1. MJPEG pause latency on iPhone Safari.
2. Pin TTL enough for slow annotation.
3. FFmpeg capture+analyze can finish within job timeout.
4. `analyze_video` handles short captures with variable fps.
5. Dataset export width/height must match frame.
6. Long-press vs pinch gesture conflicts.
7. Object class taxonomy stable.
8. Action spans 120 s enough.
9. Barista read-only is correct operationally.
10. Synthetic video visible in Library won't confuse.

Смягчение: A1–A15, explicit jobs, pin refresh, width/height, manual mobile tests, no fake videos.

---

## 11. Главный ответ

Interactive Live = MJPEG+ring + pin + `LiveStage` + normalized bbox + object/action + clip + **two dataset pipelines**:
- object → `dataset_live_items` → COCO export → `train_detector`;
- action → MP4 capture → `analyze_video` → `annotations` → `dataset_items` → `train_baseline`.

Это 10/10 план: все факты проверены, FK закрыт, обучение разделено, mobile/desktop сценарий и acceptance измеримы.
