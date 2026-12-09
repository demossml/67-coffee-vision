# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: mobile.spec.ts >> мобильное меню открывает разделы
- Location: tests/e2e/mobile.spec.ts:5:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.click: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByRole('link', { name: 'Смены' })

```

# Page snapshot

```yaml
- generic [ref=e3]:
  - region "Notifications alt+T"
  - banner [ref=e4]:
    - generic [ref=e5]:
      - generic [ref=e6]: EdgeVision Studio
      - generic [ref=e7]: VISION STUDIO
    - button "Меню" [active] [ref=e8] [cursor=pointer]
  - navigation [ref=e13]:
    - link "Dashboard" [ref=e14] [cursor=pointer]:
      - /url: /
    - link "Live" [ref=e20] [cursor=pointer]:
      - /url: /live
    - link "События" [ref=e24] [cursor=pointer]:
      - /url: /events
    - link "Библиотека" [ref=e27] [cursor=pointer]:
      - /url: /library
    - link "Разметка" [ref=e30] [cursor=pointer]:
      - /url: /annotation
    - link "Датасеты" [ref=e36] [cursor=pointer]:
      - /url: /datasets
    - link "Модели" [ref=e41] [cursor=pointer]:
      - /url: /models
    - link "Обучение" [ref=e45] [cursor=pointer]:
      - /url: /training
    - link "Оценка" [ref=e49] [cursor=pointer]:
      - /url: /evaluation
    - link "Аналитика" [ref=e52] [cursor=pointer]:
      - /url: /analytics
    - link "AI-помощник" [ref=e56] [cursor=pointer]:
      - /url: /assistant
    - link "Камеры" [ref=e59] [cursor=pointer]:
      - /url: /cameras
    - link "Зоны" [ref=e63] [cursor=pointer]:
      - /url: /zones
    - link "Уведомления" [ref=e69] [cursor=pointer]:
      - /url: /alerts
    - link "Активное обучение" [ref=e72] [cursor=pointer]:
      - /url: /review
    - link "Настройки" [ref=e78] [cursor=pointer]:
      - /url: /settings
  - main [ref=e82]:
    - generic [ref=e83]:
      - generic [ref=e85]:
        - heading "Dashboard" [level=1] [ref=e86]
        - paragraph [ref=e87]: Локальный Vision Engine · без Cloudflare
      - generic [ref=e88]:
        - heading "Требует внимания" [level=3] [ref=e90]
        - list [ref=e92]:
          - listitem [ref=e93]:
            - 'link "Экспериментов с ошибкой: 2 →" [ref=e94] [cursor=pointer]':
              - /url: /training
      - generic [ref=e95]:
        - generic [ref=e96]:
          - heading "Vision Engine" [level=3] [ref=e98]
          - generic [ref=e99]:
            - generic [ref=e100]:
              - generic [ref=e101]: Статус камеры
              - generic [ref=e102]: connected
            - generic [ref=e103]:
              - generic [ref=e104]: Модель
              - generic [ref=e105]: loaded
            - generic [ref=e106]:
              - generic [ref=e107]: Работает
              - generic [ref=e108]: да
            - generic [ref=e109]:
              - generic [ref=e110]: Людей в кадре
              - generic [ref=e111]: "2"
            - generic [ref=e112]:
              - generic [ref=e113]: FPS источника
              - generic [ref=e114]: "0.3"
            - generic [ref=e115]:
              - generic [ref=e116]: FPS анализа
              - generic [ref=e117]: "0.3"
            - generic [ref=e118]:
              - generic [ref=e119]: Инференс, мс
              - generic [ref=e120]: "12.8"
            - generic [ref=e121]:
              - generic [ref=e122]: RSS, МБ
              - generic [ref=e123]: "364.9"
            - generic [ref=e124]:
              - generic [ref=e125]: Load avg
              - generic [ref=e126]: "3.36"
        - generic [ref=e127]:
          - heading "Источники" [level=3] [ref=e129]
          - generic [ref=e130]:
            - list [ref=e131]:
              - listitem [ref=e132]:
                - generic [ref=e133]: Камера 1
                - generic [ref=e134]: connected
              - listitem [ref=e135]:
                - generic [ref=e136]: Камера 2
                - generic [ref=e137]: connected
            - link "Открыть Live →" [ref=e138] [cursor=pointer]:
              - /url: /live
        - generic [ref=e139]:
          - heading "Модели" [level=3] [ref=e141]
          - list [ref=e143]:
            - listitem [ref=e144]:
              - generic [ref=e145]: MediaPipe Pose Landmarker Lite
              - generic [ref=e146]: pose_estimation · v1.0.0 · active
        - generic [ref=e147]:
          - heading "Записи и разметка" [level=3] [ref=e149]
          - generic [ref=e150]:
            - generic [ref=e151]:
              - generic [ref=e152]: Видео
              - generic [ref=e153]: "0"
            - generic [ref=e154]:
              - generic [ref=e155]: Аннотации
              - generic [ref=e156]: "0"
            - link "Библиотека →" [ref=e157] [cursor=pointer]:
              - /url: /library
        - generic [ref=e158]:
          - heading "Обучение" [level=3] [ref=e160]
          - generic [ref=e161]:
            - generic [ref=e162]:
              - generic [ref=e163]: Эксперименты
              - generic [ref=e164]: "2"
            - link "Training →" [ref=e165] [cursor=pointer]:
              - /url: /training
        - generic [ref=e166]:
          - heading "Режим" [level=3] [ref=e168]
          - generic [ref=e169]:
            - generic [ref=e170]:
              - generic [ref=e171]: Развёртывание
              - generic [ref=e172]: локальный компьютер
            - generic [ref=e173]:
              - generic [ref=e174]: MetaStore
              - generic [ref=e175]: SQLite (data/studio.db)
            - generic [ref=e176]:
              - generic [ref=e177]: BlobStore
              - generic [ref=e178]: диск data/
            - paragraph [ref=e179]: Cloudflare не используется.
  - navigation [ref=e180]:
    - link "Dashboard" [ref=e181] [cursor=pointer]:
      - /url: /
    - link "Live" [ref=e187] [cursor=pointer]:
      - /url: /live
    - link "События" [ref=e191] [cursor=pointer]:
      - /url: /events
    - link "Активное обучение" [ref=e194] [cursor=pointer]:
      - /url: /review
    - link "Настройки" [ref=e200] [cursor=pointer]:
      - /url: /settings
```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | 
  3  | test.use({ viewport: { width: 390, height: 844 } });
  4  | 
  5  | test("мобильное меню открывает разделы", async ({ page }) => {
  6  |   await page.goto("/");
  7  |   await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  8  |   await expect(page.getByRole("button", { name: "Меню" })).toBeVisible();
  9  | 
  10 |   await page.getByRole("button", { name: "Меню" }).click();
> 11 |   await page.getByRole("link", { name: "Смены" }).click();
     |                                                   ^ Error: locator.click: Test timeout of 30000ms exceeded.
  12 |   await expect(page).toHaveURL(/\/shifts$/);
  13 |   await expect(page.getByRole("heading", { name: "Смены" })).toBeVisible();
  14 | });
  15 | 
  16 | test("настройки доступны на мобильном и без горизонтального скролла", async ({ page }) => {
  17 |   await page.goto("/");
  18 |   await page.getByRole("button", { name: "Меню" }).click();
  19 |   await page.getByRole("link", { name: "Настройки" }).first().click();
  20 |   await expect(page.getByRole("heading", { name: "Настройки" })).toBeVisible();
  21 | 
  22 |   const overflow = await page.evaluate(
  23 |     () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  24 |   );
  25 |   expect(overflow).toBeLessThanOrEqual(1);
  26 | });
  27 | 
  28 | test("очередь проверки открывается на мобильном", async ({ page }) => {
  29 |   await page.goto("/review");
  30 |   await expect(page.getByRole("heading", { name: "Очередь проверки" })).toBeVisible();
  31 | });
  32 | 
  33 | test("нижняя навигация ведёт в ключевые разделы", async ({ page }) => {
  34 |   await page.goto("/");
  35 |   await page.getByRole("link", { name: "Сверка" }).click();
  36 |   await expect(page).toHaveURL(/\/reconciliation$/);
  37 |   await expect(page.getByRole("heading", { name: "Сверка" })).toBeVisible();
  38 | 
  39 |   await page.getByRole("link", { name: "Настройки" }).last().click();
  40 |   await expect(page).toHaveURL(/\/settings$/);
  41 | });
  42 | 
```