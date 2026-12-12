import { describe, expect, it } from "vitest";

import { ActivityEngine } from "../activity.js";

const zone = {
  id: "z1",
  purpose: "prep",
  polygon: [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
};

const hand = { kp: [500, 500, 0, 600, 600, 0] };
const pose = { kp: [500, 500, 0, 1] };

describe("ActivityEngine", () => {
  it("начинает и закрывает preparing по руке в зоне", () => {
    const engine = new ActivityEngine();
    const start = engine.update(1000, { objects: [], hands: [hand], poses: [pose], zones: [zone] });
    expect(start.some((e) => e.type === "preparing" && e.ended_ms === undefined)).toBe(true);

    const end = engine.update(3000, { objects: [], hands: [], poses: [], zones: [zone] });
    const preparing = end.find((e) => e.type === "preparing");
    expect(preparing?.ended_ms).toBe(3000);
    expect(preparing?.duration_ms).toBe(2000);
    expect(end.some((e) => e.type === "absent")).toBe(true);
  });

  it("flush закрывает активные окна как stale", () => {
    const engine = new ActivityEngine();
    engine.update(1000, { objects: [], hands: [hand], poses: [pose], zones: [zone] });
    const flushed = engine.flush(5000);
    const preparing = flushed.find((e) => e.type === "preparing");
    expect(preparing?.ended_ms).toBe(5000);
    expect(preparing?.status).toBe("stale");
    expect(engine.flush(6000)).toEqual([]);
  });

  it("детектирует телефон у руки и не смешивает с готовкой", () => {
    const engine = new ActivityEngine();
    const events = engine.update(1000, {
      objects: [{ label: "cell phone", bbox: [0.45, 0.45, 0.55, 0.55] }],
      hands: [hand],
      poses: [pose],
      zones: [zone],
    });
    expect(events.some((e) => e.type === "phone_use")).toBe(true);
    expect(events.some((e) => e.type === "preparing")).toBe(false);
  });
});
