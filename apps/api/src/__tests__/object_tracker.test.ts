import { describe, expect, it } from "vitest";

import { ObjectTracker } from "../object_tracker.js";

const det = (label: string, x: number, y: number) => ({
  label,
  score: 0.9,
  bbox: [x, y, x + 10, y + 10] as [number, number, number, number],
});

describe("ObjectTracker", () => {
  it("сохраняет ID при небольшом смещении", () => {
    const tracker = new ObjectTracker();
    const first = tracker.update([det("cup", 0, 0)], 1000);
    const second = tracker.update([det("cup", 2, 1)], 1300);
    expect(second[0].id).toBe(first[0].id);
    expect(second[0].history).toHaveLength(2);
  });

  it("не склеивает разные классы", () => {
    const tracker = new ObjectTracker();
    tracker.update([det("cup", 0, 0)], 1000);
    const next = tracker.update([det("bottle", 0, 0)], 1300);
    expect(next.map((t) => t.label).sort()).toEqual(["bottle", "cup"]);
  });

  it("переживает краткое перекрытие и удаляется после maxMisses", () => {
    const tracker = new ObjectTracker(0.3, 2);
    const first = tracker.update([det("cup", 0, 0)], 1000);
    tracker.update([], 1300);
    const back = tracker.update([det("cup", 1, 0)], 1600);
    expect(back[0].id).toBe(first[0].id);
    tracker.update([], 1900);
    tracker.update([], 2200);
    tracker.update([], 2500);
    expect(tracker.active()).toHaveLength(0);
  });
});
