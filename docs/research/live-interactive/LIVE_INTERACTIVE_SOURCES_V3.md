# LIVE_INTERACTIVE_SOURCES_V3

**Дата доступа:** 2026-12-12.  
**База кода:** `3d03be8`.

## Код

| Путь | Факт |
|------|------|
| `apps/web/src/components/LiveStage.tsx:37-317` | interactive stage, bbox, action, clip, dataset |
| `apps/web/src/pages/Live.tsx:160-175` | LiveStage integration |
| `apps/api/src/routes.ts:996-1173` | live annotations, captures, export |
| `apps/api/src/db.ts:597-743` | live object/action/dataset_live_items |
| `apps/api/src/schemas.ts:264-373` | capture/live validation |
| `apps/api/migrations/026_live_annotations.sql` | live tables |
| `apps/api/migrations/001_init.sql:4-98` | videos/annotations/dataset_items FK |
| `apps/api/src/handlers.ts:63-187` | poses JSONL + train_baseline |
| `apps/api/src/auth.ts:4` | owner/manager/barista |
| `apps/api/src/object_labels.ts` | person/static deny |
| `apps/api/migrations/023_audit.sql` | audit_log |

## Внешние primary sources

| ID | URL | Тема |
|----|-----|------|
| S1 | https://docs.frigate.video/usage/live | Frigate live view, zoom/stream |
| S2 | https://docs.frigate.video/plus/annotating | Frigate+ box annotation |
| S3 | https://docs.frigate.video/configuration/live | Frigate live config |
| S4 | https://blueirissoftware.com/ | Blue Iris product |
| S5 | https://docs.shinobi.video/ | Shinobi docs |
| S6 | https://zoneminder.readthedocs.io/ | ZoneMinder docs |
| S7 | https://www.ispyconnect.com/agent-dvr | Agent DVR |
| S8 | https://www.milestonesys.com/products/software/xprotect/ | Milestone XProtect |
| S9 | https://www.genetec.com/products/unified-security/security-center | Genetec Security Center |
| S10 | https://docs.scrypted.app/ | Scrypted docs |
| S11 | https://www.home-assistant.io/integrations/camera/ | Home Assistant camera |
| S12 | https://docs.cvat.ai/ | CVAT docs |
| S13 | https://labelstud.io/guide/ | Label Studio guide |
| S14 | https://docs.supervisely.com/ | Supervisely docs |
| S15 | https://docs.roboflow.com/ | Roboflow docs |
| S16 | https://docs.encord.com/ | Encord docs |
| S17 | https://docs.segments.ai/ | Segments.ai docs |
| S18 | https://docs.voxel51.com/ | FiftyOne docs |
| S19 | https://www.blackmagicdesign.com/products/davinciresolve | DaVinci Resolve |
| S20 | https://www.adobe.com/products/premiere.html | Premiere Pro |
| S21 | https://www.capcut.com/ | CapCut |
| S22 | https://www.descript.com/ | Descript |
| S23 | https://frame.io/ | Frame.io |
| S24 | https://runwayml.com/ | Runway |
| S25 | https://github.com/AlexxIT/go2rtc | go2rtc |
| S26 | https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events | Pointer Events |

## Оговорки

- Milestone/Genetec — enterprise reference; deep API/annotation loop не аудировался (`НЕ ПРОВЕРЕНО`).
- Frigate+ — cloud-adjacent product; мы берём только UX-паттерны, не облако.
- Цены/лицензии могут меняться; в плане не используются как критерий выбора.
- Для Blue Iris/Agent DVR ссылки ведут на официальный продукт; конкретные версии функций проверять перед реализацией.
