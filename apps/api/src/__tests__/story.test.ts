import { describe, expect, it } from "vitest";

import { buildStory } from "../story.js";

describe("buildStory", () => {
  it("описывает вход, выход и длительность", () => {
    const { text, items } = buildStory([
      { id: "e1", type: "zone_enter", ts_utc: "2026-01-01T10:00:00Z", payload_json: '{"zone_name":"Бар"}' },
      { id: "e2", type: "zone_exit", ts_utc: "2026-01-01T10:02:00Z", duration_ms: 120000, payload_json: '{"zone_name":"Бар"}' },
    ]);
    expect(items).toHaveLength(2);
    expect(text).toContain("вошёл в зону «Бар»");
    expect(text).toContain("вышел из зоны «Бар» (120 с)");
  });

  it("добавляет наблюдение о кистях и треках", () => {
    const { text } = buildStory([], { hands: 2, tracks: 1 });
    expect(text).toContain("Видно кистей: 2");
    expect(text).toContain("Отслеживается треков: 1");
  });

  it("убирает дребезг вход/выход короче секунды", () => {
    const { items } = buildStory([
      { id: "e1", type: "zone_enter", ts_utc: "2026-01-01T10:00:00Z", payload_json: '{"zone_name":"Бар"}' },
      { id: "e2", type: "zone_exit", ts_utc: "2026-01-01T10:00:00Z", duration_ms: 200, payload_json: '{"zone_name":"Бар"}' },
    ]);
    expect(items).toHaveLength(0);
  });

  it("дедуплицирует одинаковые события в 10 секундах", () => {
    const { items } = buildStory([
      { id: "e1", type: "zone_enter", ts_utc: "2026-01-01T10:00:00Z", payload_json: '{"zone_name":"Бар"}' },
      { id: "e2", type: "zone_enter", ts_utc: "2026-01-01T10:00:05Z", payload_json: '{"zone_name":"Бар"}' },
    ]);
    expect(items).toHaveLength(1);
  });

  it("описывает близость руки к объекту", () => {
    const { text } = buildStory([], { interactions: ["cup"] });
    expect(text).toContain("Рука рядом с объектом: cup");
  });

  it("добавляет объекты", () => {
    const { text } = buildStory([], { objects: ["cup", "cup", "chair"] });
    expect(text).toContain("Обнаружены объекты: cup, chair");
  });

  it("добавляет наблюдение о людях", () => {
    const { text } = buildStory([], { people: 0 });
    expect(text).toContain("людей нет");
  });
});
