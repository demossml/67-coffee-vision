# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: nav.spec.ts >> страница /reconciliation открывается без ошибок
- Location: tests/e2e/nav.spec.ts:20:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Сверка' }).first()
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { name: 'Сверка' }).first() with timeout 5000ms
  - waiting for getByRole('heading', { name: 'Сверка' }).first()

```

```yaml
- region "Notifications alt+T"
- complementary:
  - text: EdgeVision Studio VISION STUDIO
  - navigation:
    - link "Dashboard":
      - /url: /
      - img
      - text: Dashboard
    - link "Live":
      - /url: /live
      - img
      - text: Live
    - link "События":
      - /url: /events
      - img
      - text: События
    - link "Библиотека":
      - /url: /library
      - img
      - text: Библиотека
    - link "Разметка":
      - /url: /annotation
      - img
      - text: Разметка
    - link "Датасеты":
      - /url: /datasets
      - img
      - text: Датасеты
    - link "Модели":
      - /url: /models
      - img
      - text: Модели
    - link "Обучение":
      - /url: /training
      - img
      - text: Обучение
    - link "Оценка":
      - /url: /evaluation
      - img
      - text: Оценка
    - link "Аналитика":
      - /url: /analytics
      - img
      - text: Аналитика
    - link "AI-помощник":
      - /url: /assistant
      - img
      - text: AI-помощник
    - link "Камеры":
      - /url: /cameras
      - img
      - text: Камеры
    - link "Зоны":
      - /url: /zones
      - img
      - text: Зоны
    - link "Уведомления":
      - /url: /alerts
      - img
      - text: Уведомления
    - link "Активное обучение":
      - /url: /review
      - img
      - text: Активное обучение
    - link "Настройки":
      - /url: /settings
      - img
      - text: Настройки
  - text: Local · TypeScript UI · Python Engine
- main
```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | 
  3  | const PAGES = [
  4  |   { path: "/", title: "Dashboard" },
  5  |   { path: "/live", title: "Live" },
  6  |   { path: "/events", title: "События" },
  7  |   { path: "/library", title: "Video Library" },
  8  |   { path: "/cameras", title: "Камеры" },
  9  |   { path: "/zones", title: "Зоны" },
  10 |   { path: "/receipts", title: "Чеки" },
  11 |   { path: "/reconciliation", title: "Сверка" },
  12 |   { path: "/shifts", title: "Смены" },
  13 |   { path: "/alerts", title: "Уведомления" },
  14 |   { path: "/review", title: "Очередь проверки" },
  15 |   { path: "/evaluation", title: "Evaluation" },
  16 |   { path: "/settings", title: "Настройки" },
  17 | ];
  18 | 
  19 | for (const page of PAGES) {
  20 |   test(`страница ${page.path} открывается без ошибок`, async ({ page: browserPage }) => {
  21 |     const errors: string[] = [];
  22 |     browserPage.on("pageerror", (err) => errors.push(err.message));
  23 |     await browserPage.goto(page.path);
> 24 |     await expect(browserPage.getByRole("heading", { name: page.title }).first()).toBeVisible();
     |                                                                                  ^ Error: expect(locator).toBeVisible() failed
  25 |     await expect(browserPage.getByText("Ошибка").first()).toHaveCount(0);
  26 |     expect(errors).toEqual([]);
  27 |   });
  28 | }
  29 | 
  30 | test("навигация переключает разделы", async ({ page }) => {
  31 |   await page.goto("/");
  32 |   await page.getByRole("link", { name: "Настройки" }).first().click();
  33 |   await expect(page).toHaveURL(/\/settings$/);
  34 |   await expect(page.getByRole("heading", { name: "Настройки" }).first()).toBeVisible();
  35 |   await page.getByRole("link", { name: "Камеры" }).first().click();
  36 |   await expect(page).toHaveURL(/\/cameras$/);
  37 |   await expect(page.getByRole("heading", { name: "Камеры" }).first()).toBeVisible();
  38 | });
  39 | 
  40 | test("настройки показывают значения с сервера", async ({ page }) => {
  41 |   await page.goto("/settings");
  42 |   await expect(page.getByText("FPS анализа поз").first()).toBeVisible();
  43 |   const slider = page.locator('[role="slider"]').first();
  44 |   await expect(slider).toBeVisible();
  45 |   const value = Number(await slider.getAttribute("aria-valuenow"));
  46 |   expect(value).toBeGreaterThan(0);
  47 | });
  48 | 
```