import { describe, expect, it } from "vitest";

import { clipRange } from "../clips.js";

describe("clipRange", () => {
  it("берёт окно вокруг события", () => {
    expect(clipRange(10_000, 4_000, 60_000)).toEqual({ startMs: 10_000, endMs: 14_000 });
  });

  it("не выходит за длительность записи", () => {
    expect(clipRange(9_000, 5_000, 12_000)).toEqual({ startMs: 9_000, endMs: 12_000 });
  });

  it("подставляет минимум для события без длительности", () => {
    const range = clipRange(null, null, null);
    expect(range.startMs).toBe(0);
    expect(range.endMs).toBe(5000);
  });

  it("не создаёт пустое окно", () => {
    const range = clipRange(5_000, 0, null);
    expect(range.endMs - range.startMs).toBeGreaterThanOrEqual(200);
  });
});
