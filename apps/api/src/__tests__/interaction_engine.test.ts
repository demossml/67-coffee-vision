import { describe, expect, it } from "vitest";

import { InteractionEngine } from "../interaction_engine.js";

const obj = (id: string, x: number, y: number) => ({
  id, label: "cup", score: 0.9, bbox: [x, y, x + 0.1, y + 0.1] as [number, number, number, number],
});
const handAt = (x: number, y: number) => ({ kp: [x * 1000, y * 1000, 0] });

describe("InteractionEngine", () => {
  it("проход мимо не создаёт взятие", () => {
    const engine = new InteractionEngine();
    const events = engine.update(1000, [obj("o1", 0.5, 0.5)], [handAt(0.1, 0.1)]);
    expect(events.some((e) => e.type === "object_pickup")).toBe(false);
  });

  it("приближение без движения — только candidate", () => {
    const engine = new InteractionEngine();
    const all: ReturnType<InteractionEngine["update"]> = [];
    all.push(...engine.update(1000, [obj("o1", 0.5, 0.5)], [handAt(0.55, 0.55)]));
    for (let i = 0; i < 3; i += 1) all.push(...engine.update(1100 + i * 100, [obj("o1", 0.5, 0.5)], [handAt(0.55, 0.55)]));
    expect(all.some((e) => e.type === "hand_object_contact_candidate")).toBe(true);
    expect(all.some((e) => e.type === "object_pickup")).toBe(false);
  });

  it("взятие, перемещение и размещение подтверждаются", () => {
    const engine = new InteractionEngine();
    const hand = handAt(0.55, 0.55);
    const all: ReturnType<InteractionEngine["update"]> = [];
    all.push(...engine.update(1000, [obj("o1", 0.5, 0.5)], [hand]));
    all.push(...engine.update(1100, [obj("o1", 0.5, 0.5)], [hand]));
    all.push(...engine.update(1200, [obj("o1", 0.5, 0.5)], [hand]));
    all.push(...engine.update(1300, [obj("o1", 0.55, 0.55)], [handAt(0.6, 0.6)]));
    all.push(...engine.update(1400, [obj("o1", 0.7, 0.7)], [handAt(0.75, 0.75)]));
    for (let i = 0; i < 5; i += 1) all.push(...engine.update(1500 + i * 100, [obj("o1", 0.7, 0.7)], [handAt(0.75, 0.75)]));
    expect(all.some((e) => e.type === "object_pickup")).toBe(true);
    expect(all.some((e) => e.type === "object_placed")).toBe(true);
    expect(all.some((e) => e.type === "interaction_completed")).toBe(true);
  });

  it("потеря предмета фиксируется", () => {
    const engine = new InteractionEngine();
    engine.update(1000, [obj("o1", 0.5, 0.5)], []);
    const all: ReturnType<InteractionEngine["update"]> = [];
    for (let i = 0; i < 6; i += 1) all.push(...engine.update(1100 + i * 100, [], []));
    expect(all.some((e) => e.type === "object_lost")).toBe(true);
  });
});
