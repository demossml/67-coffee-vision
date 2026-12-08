# UX/UI-исследование: операции, POS и workforce-аналитика

Дата источников: 2026-12-08. Метод: официальные help-center статьи, продуктовые страницы,
release notes, страницы мобильных приложений. Обозначения:
**подтверждено** — прямо в официальной документации; **заявлено** — маркетинг;
**нет публичных данных** — искали и не нашли; **недоступно** — страница отдаёт 403.

## 1. Информационная архитектура: что общего

| Продукт | Основная навигация | Подтверждено |
|---|---|---|
| Toast | POS, Toast IQ, Hardware, Online ordering, Marketing, KDS, Payments; мобильное приложение: live sales, manager log, team | да |
| Square for Restaurants | Home, Reports, Orders & payments (Disputes), Items, Staff/Team, Shifts, Customers | да |
| 7shifts | Dashboard, Schedule, Time Clock, Tasks, Log Book, Reports, Team, Payroll, Hiring, Tips, Settings | да |
| Homebase | Manage shifts, Pay team, Manage HR, Run operations | да |
| PreciTaste | Forecast, Prep, Production, Ordering, Vision AI, Checklists, Inventory, Recipes, Analytics, AI Access | да |
| Winnow | Track, VisionAI, VisionAI+, Foresight, VisionPW, Hub | да |
| Restaurant365 | Accounting, Inventory, Workforce, Payroll, AI | да |
| Crunchtime / Zenput | Operational Intelligence, Inventory, Labor, Ops Execution, Kitchen, Learning | да |

**Вывод 1.** Зрелые продукты разделяют «денежный» и «рабочий» контуры: KPI-дашборд
читают, а очередь инцидентов/задач разбирают. Это разные экраны с разными действиями.

**Вывод 2.** Live-видео — это режим раздела «Камеры», а не отдельная бизнес-сущность;
отчёты и события живут отдельно.

## 2. Owner Dashboard: подтверждённые паттерны

| Паттерн | Где подтверждён | Как применять |
|---|---|---|
| KPI + сравнение с тем же днём прошлой недели/года | Toast (моб.), 7shifts, Square | селектор baseline на графике, не в настройках |
| «Что происходит сегодня → требует внимания» с приоритетами | 7shifts Overview Dashboard | блок «Требует внимания» на Dashboard Coffee Vision |
| Одобрение/отклонение прямо из карточки | 7shifts (requests), Square (disputes) | подтверждение событий из списка |
| Каждый показатель с определением/знаменателем | Square (metric definitions, help mode) | подпись «по N интервалам из M» |
| Прогноз/факт/скорректированный прогноз тремя линиями | 7shifts | будущие графики смен |
| Мобильный экран = «посмотреть и одобрить», не анализ | 7shifts, Toast Now | мобильный Dashboard без тяжёлого видео |

## 3. Разбор инцидентов и доказательств

Наиболее документированный публичный аналог — **Square Disputes**:

- очередь с фильтром «Need a response»;
- пакет доказательств (чек, фото, переписка);
- решение «accept / challenge», дедлайн;
- статус по каждому элементу;
- карточка результата: dispute rate, win rate, funds protected;
- отдельные права на просмотр и ответ.

**Crunchtime / Zenput Ops Execution** добавляет операции:

- аудит → авто-провал пункта → автоматическая корректирующая задача;
- отслеживание past-due и повторных проблем;
- AI-валидация фото **помечает** плохие снимки, но решение за человеком;
- полная история версий аудита.

**Winnow** (CV-продукт) документирует исправление машинных записей: перекатегоризация
или удаление транзакции, доступ по роли, окно «сегодня/вчера» на планшете, старые — в Hub.

**Вывод.** Индустрия решает проблему ошибок CV не «порогом уверенности», а
машиной состояний + доказательством + решением человека + аудитом.

## 4. AI-ассистенты: что подтверждено

| Продукт | Ассистент | Что раскрыто |
|---|---|---|
| Toast | Toast IQ | встроен в платформу, отвечает по данным бизнеса; confidence UI не документирован |
| Square | Squaremates (ex-Managerbot) | «может ошибаться, проверяйте ответы», «не на каждый вопрос есть ответ», работает в правах пользователя |
| 7shifts | Operational Insights | сводка по log book/sales/labor; минимум 5 записей; сводку нельзя редактировать |
| PreciTaste | AI Access (BYO ChatGPT/Claude/Grok) | строка provenance «Answered from live PreciTaste data» |
| Restaurant365 | AI Advisor (early access) | natural-language запросы по P&L; confidence UI не публичен |

**Ни один продукт не документирует пользовательский confidence-score.** Вместо этого:
дисклеймер о возможных ошибках, ограничение данных, provenance-строка, возможность
исправить/перегенерировать.

**Решение для Coffee Vision:** не показывать «процент уверенности», который нельзя
откалибровать; показывать **период, использованные строки, основания, ограничения**
и статус события. Именно так реализован локальный помощник.

## 5. Как продукты обходят ложные срабатывания CV

| Паттерн | Подтверждено у | Суть |
|---|---|---|
| Ручная коррекция машинной записи | Winnow | перекатегоризация/удаление, роль, окно по времени |
| Флаг для проверки, не авто-вердикт | Crunchtime | AI-фото помечается, человек решает |
| Сразу показывать конфликт/исключение | PreciTaste | «conflicting tray flagged at once», email-алерт |
| Явная маркировка «иллюстрация, не данные» | PreciTaste | примеры в маркетинге подписаны |
| Карантин неаудированного AI-контента | Toast (robots.txt) | AI-отчёты закрыты от индексации до проверки |
| Дисклеймер + валидация | Square | «LLM могут ошибаться» |
| Неизменяемая сводка + фидбек | 7shifts | нельзя редактировать, можно сообщить о проблеме |

## 6. Мобильные паттерны

- Мобильный = «посмотреть и одобрить»: карточки запросов с deep-link в экран решения (7shifts).
- KPI-виджеты: продажи, транзакции, средний чек, «кто работает» (Square iOS, Toast Now).
- Offline-first с явным статусом синхронизации (SmartSense Assure).
- Крупные цели, прогресс-бар, «сохранить и продолжить» (PreciTaste Checklists).

## 7. Чего не копировать

- Скоринг сотрудников и «настроение» по видео — конфликт с анонимностью и трудовыми рисками.
- AI-сводка без возможности исправления при малом штате.
- Скрывать уверенность полностью: у нас `uncertain` — обязательное состояние.
- Метрика без определения и знаменателя.
- Дашборд «только для наблюдения»: каждое событие должно вести к действию.

## 8. Что уже применено в Coffee Vision

| Паттерн | Реализация |
|---|---|
| Очередь событий со статусами | `/events`: фильтр, подтвердить/отклонить (`PATCH /api/v1/events/:id`) |
| «Требует внимания» с приоритетом | Dashboard: камера, ошибки заданий/видео/экспериментов |
| Ответ ассистента с периодом/основаниями/ограничениями | `/assistant` |
| Deep-link KPI → интервал видео | ссылки из ответа в `/annotation?video=&start=&end=` |
| Честные пустые состояния | Events/Assistant/Analytics: объяснение, что данных ещё нет |

## 9. Что делать дальше (по исследованию)

1. Трёхпанельный разбор события: список → видео с предвыбранным интервалом → доказательства/решение.
2. Append-only история решений по событию (кто, когда, комментарий).
3. Очередь сопоставления чеков в стиле Square Disputes (когда появится POS).
4. Метрики с знаменателем и определением в тултипах.
5. Мобильная версия — только одобрение событий и KPI, без длинного видео.

## 10. Источники (проверено 2026-12-08)

- Toast: pos.toasttab.com/products/toast-iq, toast-iq-grow, robots.txt; play.google.com/...toastoperator; updates.toasttab.com (KDS timers)
- Square: squareup.com/help/us/en/article/5381, 6433, 8142, 6140, 5618, 8617, 8361; squareup.com/us/en/restaurants/capabilities
- 7shifts: kb.7shifts.com/hc/en-us/articles/4417519711251, 16116762732947, 33531522344339; 7shifts.com/reports, /manager-log-book
- Homebase: joinhomebase.com/task-manager, /timesheets
- MarketMan: marketman.com/platform/restaurant-inventory-management-software
- PreciTaste: precitaste.com/vision-ai, /checklist, /data-analytics
- Winnow: winnowsolutions.com/solutions; help.winnowsolutions.com/en/articles/12710145
- Restaurant365: restaurant365.com/workforce/logbook, /ai
- Crunchtime: crunchtime.com/operations-execution, /operational-intelligence
- SmartSense (Jolt): smartsense.co/operate, /assure
- Agot AI: домены недоступны/404 — **не использован**
