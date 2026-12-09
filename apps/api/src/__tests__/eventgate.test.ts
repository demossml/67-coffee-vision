import { describe, expect, it } from "vitest";

import { EventGate } from "../eventgate.js";

describe("EventGate", () => {
  it("гистерезис входа и выхода", () => {
    const gate = new EventGate();
    expect(gate.shouldEnter(1)).toBe(false);
    expect(gate.shouldEnter(2)).toBe(true);
    expect(gate.shouldExit(3)).toBe(false);
    expect(gate.shouldExit(4)).toBe(true);
  });

  it("cooldown и merge блокируют слишком частые события", () => {
    const gate = new EventGate({ ...{ dwellMs: 1, debounceMs: 1, hysteresisIn: 2, hysteresisOut: 4, minConfidence: 0.5, confidentThreshold: 0.8 }, cooldownMs: 1000, mergeGapMs: 2000 });
    expect(gate.accept("cam1:zone", 10_000)).toBe(true);
    expect(gate.accept("cam1:zone", 10_500)).toBe(false);
    expect(gate.accept("cam1:zone", 12_500)).toBe(true);
    expect(gate.accept("cam2:zone", 10_600)).toBe(true);
  });
});
