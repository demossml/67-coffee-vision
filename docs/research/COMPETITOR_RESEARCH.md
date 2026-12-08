# Конкурентное исследование: AI-видеоаналитика для ресторанов, кофеен и ритейла

Дата: 2026-12-08. Метод: прямое чтение официальных доменов вендоров (включая
JS-рендеренные страницы), плюс два сторонних обзора **только для поиска** продуктов.
Маркетинговые страницы не принимались за доказательство возможностей.

Обозначения: **подтверждено** — есть на официальной странице (продукт/цена/демо);
**заявлено** — маркетинговое утверждение без технических деталей/демо;
**не публично** — не удалось проверить; **не продукт** — домен парковки/продажи.

## 1. Проверенный список продуктов

| Продукт | Кто | Задача | POS назван | Цена | UI публично | Стадия |
|---|---|---|---|---|---|---|
| **SpectorX** | spectorx.io (pre-seed) | время простоя столиков, жизненный цикл, алерты | нет | $99–249/точка/мес | да (симуляция) | pre-seed |
| **NAARU** | naaru.app | сервисные KPI + POS-исключения + кухня | да (R365, Toast, Aloha — Custom) | $200/точка/мес | да (3 макета) | ранняя, есть клиенты |
| **UrSpayce VISTA** | urspayce.com (Индия) | SOP/гигиена/очереди/посещаемость | нет | нет | да (слайдер Camera→VISTA) | 2 POC |
| **OpsScout** | opsscout.ai | столы/гости/официанты | нет | «валидируется» | частично | pre-product |
| **StorePulse** | storepulse.ai (Индия) | трафик + гигиена + очередь | нет | нет | частично | заявлены 1000+ камер |
| **Eyezilla** | eyezilla.ai (UK) | тайминги шагов сервиса, отчёт | «интегрируется», бренды нет | £150–300/мес | частично | ранняя |
| **DeepObserve** | deepobserve.ai | PPE/безопасность/ANPR, универсальная | нет | нет | да (мок с confidence) | платформа |
| **Savi** | savi.systems | — | — | — | нет | **не продукт** |
| **Ceova** | ceova.com | — | — | домен за $4 055 | нет | **не продукт** |

Дополнительно проверены: **PreciTaste, Dragontail, Winnow, Solink, DTiQ, Wobot AI,
Hoptix, TableIQ, Spot AI, Staqu JARVIS, Cloudpick** (см. §3). **Agot AI** найти не
удалось (домены не отвечают) — в выводах не используется.

## 2. Профили ключевых продуктов

### SpectorX — ближайший архитектурный аналог локальной системы
- **Подтверждено:** edge-appliance на существующих камерах, модель сцены (зоны/столики),
  машина состояний `Occupied → Guests departed → Vacant → Unattended`, метрика
  «мёртвое время столика» как первый модуль в пилоте.
- **Подтверждено:** отказ от распознавания лиц, только операционные события.
- **Цена:** Starter $99–149, Growth $199–249, Enterprise custom.
- **Честность:** демо помечено «Simulated data · illustrative», компания прямо пишет,
  что измеримых результатов у клиентов ещё нет.
- **Источник:** https://spectorx.io

### NAARU — самый полный публичный workflow «событие → клип → решение»
- **Подтверждено:** Floor View (столы T1–T12, состояния, «13m без сброса»), KPI смены,
  очередь исключений с прикреплённым клипом и статусами («Cleared»), kitchen safety
  (перчатки/сетка/зоны), дневные дайджесты, мультилокация.
- **POS:** прямые интеграции только в Custom (Restaurant365, Toast, Aloha); Standard —
  «рядом с вашим POS».
- **Цена:** $200/точка/мес. **Источник:** https://naaru.app

### UrSpayce VISTA — самый релевантный набор детекций для кофейни
- **Подтверждено:** 10 категорий/35+ сценариев, включая кофейные: «sleeves rolled up»,
  «milk out of the fridge», «expired espresso shot», «ice-tank lid open», «barista craft»,
  «no gloves/hairnet», «dirty table», «no cashier», «queue past threshold».
- **UI:** слайдер «сырое видео ↔ VISTA overlay», плитки outlet-дашборда (SOP %, инциденты,
  средняя очередь, посетители), три уровня: точка → регион → головной офис, экспорт CSV/PDF.
- **Интеграции:** RTSP/ONVIF, список камер (Hikvision, CP Plus, Dahua, Axis, Bosch);
  POS не назван. **Стадия:** 2 POC (300 и 31 точка). **Источник:** urspayce.com/en/products/vista

### OpsScout — минимальные подтверждённые возможности
- **Подтверждено:** детекция столов, гостей, официантов; всё остальное помечено
  «potential application» с дисклеймером, что нужна отдельная валидация/POS/KDS.
- **Честность:** «Illustrative concept. No score values are shown», цены «валидируются»,
  приватность «to be confirmed». **Источник:** https://opsscout.ai

### Eyezilla — тайминги FOH и отчёт «светофор»
- **Подтверждено:** тайминги шагов сервиса, отчёт с traffic-light, цена £150/300 в месяц.
- **Не подтверждено:** бренд POS, скриншоты консоли. **Источник:** https://eyezilla.ai

### DeepObserve — единственный с числовым confidence в UI
- **Подтверждено:** мок командного центра с `PERSON — 98%`, универсальные модули
  (PPE, ANPR, качество), не ресторанный продукт.
- **Источник:** https://deepobserve.ai

## 3. Дополнительные проверенные продукты

| Продукт | Подтверждённое ядро | Чему учит |
|---|---|---|
| **PreciTaste** | Vision AI по витрине: «Glazed · 28 on hand · On plan», модули Forecast→Prep→Production→Ordering, чек-листы с фото и exception rate | Единственный пример item-level vision и замкнутого цикла «видение → прогноз → заказ» |
| **Dragontail** | 8 станций кухни, QT Camera проверяет заказ перед упаковкой, executive dashboard | Проверка соответствия заказа на выходе |
| **Winnow** | Throw & Go: камера+вес, ручная перекатегоризация/удаление транзакции, окно правки «сегодня/вчера» | Как исправлять машинные записи |
| **Solink** | AI Cloud VMS, агенты, POS-связанные клипы (бренды не раскрыты) | Loss prevention + ops в одном |
| **DTiQ** | Exception-based reporting, SmartAudit (аудит выполняют люди), таймеры drive-thru | Человеческий аудит как часть продукта |
| **Wobot AI** | SOP/PPE, speed of service, «map camera feeds with POS data» | Комплаенс на существующих камерах |
| **TableIQ** | POS+видео: order-to-table/bar ticket times, дашборд «9.2 min, 4 over SOP» по точкам | Метрика «тикет-время» с знаменателем |
| **Spot AI** | AI-агенты, демо ассистента по загруженному видео | NL-ассистент по видео |
| **Staqu JARVIS** | «see, hear, read» (видео+аудио+OCR) | Мультимодальность (высокий риск приватности) |
| **Cloudpick** | Grab-and-go CV, распознавание поведения и объектов | Транзакционный CV (другая экономика) |

## 4. Общие закономерности рынка

### 4.1 Модули сошлись
У 7/7 ресторанных продуктов есть: карта зон/столиков с таймерами; события SOP/PPE;
очередь исключений с клипом и severity; отчёт по смене/неделе; мультилокация;
человеческое подтверждение.

### 4.2 Словарь KPI
greeting→seat, time to first greeting, food arrival, service cadence, table reset,
table turn, queue wait/length, footfall, dwell, SOP compliance %, open incidents,
labour %, voids/comps/refunds, drive-thru wait.

### 4.3 Уверенность и неопределённость
- числовой confidence в UI — только DeepObserve;
- три состояния (open → acknowledged → resolved) — NAARU, UrSpayce, StorePulse;
- severity + клип — UrSpayce, StorePulse, DTiQ;
- «светофор» — Eyezilla, TableIQ;
- честная маркировка «illustrative/simulated» — SpectorX, OpsScout.

**Никто не публикует калиброванный confidence бизнес-события и долю
человеческих подтверждений.** Индустрия заменяет это статусом + доказательством.

### 4.4 Что заявлено, но обычно не подтверждено
1. «Работает с любой камерой» — список протоколов/камер публикует только UrSpayce.
2. «Интеграция с POS» — бренды называет только NAARU (Custom).
3. «Real-time алерты» — большинство работает в режиме отчётов/очередей.
4. Мультилокация — часто roadmap.
5. Item-level точность и связка «конкретный напиток ↔ конкретная выдача» —
   публично не демонстрирует **ни один** вендор.

## 5. Выводы для Coffee Vision

1. **Наша ниша — локальность + честность + связка с POS.** Рынок переполнен
   «дашбордами для наблюдения»; PreciTaste прямо формулирует: «Seeing isn't the product.
   Acting is».
2. **Не показывать сырой confidence.** Использовать `detected / uncertain / confirmed /
   rejected` + доказательство + историю решений (совпадает с AGENTS.md). Числовой
   процент показывать нельзя, пока нет калибровки.
3. **Item-level «напиток ↔ чек» — белое пятно.** Это возможный дифференциатор,
   но требует POS и аккуратной доли `uncertain`; без них обещать нельзя.
4. **Камеры:** RTSP/ONVIF через go2rtc, без браузерного RTSP; статус/потеря сигнала
   и авто-восстановление — обязательны (у нас уже есть в воркере).
5. **UX:** очередь событий с фильтром «требует решения», клип как доказательство,
   пустые состояния с объяснением, мобильный режим = одобрение, не анализ.
6. **Не копировать:** персональный скоринг сотрудников, аудио-анализ, распознавание лиц,
   демо-данные без пометки.

## 6. Источники (проверено 2026-12-08)

- SpectorX: https://spectorx.io
- NAARU: https://naaru.app, /solutions/operations, /solutions/pos-linked-video, /solutions/kitchen-safety
- UrSpayce VISTA: https://urspayce.com/en/products/vista/, /solutions/industries/restaurants/
- OpsScout: https://opsscout.ai
- StorePulse: https://storepulse.ai, https://storepulse.ai/us
- Eyezilla: https://eyezilla.ai
- DeepObserve: https://deepobserve.ai
- Savi: https://savi.systems, https://getsavi.io (только заглушка)
- Ceova: https://www.brandbucket.com/names/ceova (домен продаётся)
- PreciTaste: https://precitaste.com/vision-ai/, /checklist/, /data-analytics/
- Dragontail: https://dragontailsystems.com
- Winnow: https://winnowsolutions.com, /pricing/
- Solink: https://solink.com
- DTiQ: https://www.dtiq.com
- Wobot AI: https://wobot.ai
- Hoptix: https://hoptix.ai
- TableIQ: https://tableiq.io
- Spot AI: https://spot.ai
- Staqu: https://staqu.com
- Cloudpick: https://cloudpick.com

Негативные проверки: agot.ai/agotai.com не отвечают; intelliq.* — Agilence (POS-аналитика,
не CV); vistry.ai — HR-платформа; deepobserve.com — парковка домена.
