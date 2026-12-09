import { describe, expect, it } from "vitest";

import { allocateRingMb, RingBuffer, type RingFrame } from "../ringbuffer.js";

const frame = (fid: number, wall_ms: number, size = 10): RingFrame => ({
  fid,
  wall_ms,
  ts_ms: wall_ms,
  jpeg: Buffer.alloc(size),
});

describe("RingBuffer", () => {
  it("вытесняет кадры старше окна", () => {
    const ring = new RingBuffer(2000, 1_000_000);
    [0, 1000, 2000, 3000].forEach((t, i) => ring.push(frame(i + 1, t)));
    expect(ring.stats().frames).toBe(3);
    expect(ring.get(0)).toBeUndefined();
    expect(ring.get(3)?.fid).toBe(3);
  });

  it("вытесняет по байтам", () => {
    const ring = new RingBuffer(60_000, 25);
    for (const t of [0, 1, 2, 3]) ring.push(frame(t, t, 10));
    expect(ring.stats().bytes).toBeLessThanOrEqual(25);
    expect(ring.stats().frames).toBe(2);
  });

  it("pin удерживает кадры и range возвращает окно", () => {
    const ring = new RingBuffer(1000, 1_000_000);
    ring.push(frame(1, 0));
    ring.pin(0, 10_000);
    ring.push(frame(2, 2000));
    expect(ring.get(1)?.fid).toBe(1);
    expect(ring.range(0, 2000)).toHaveLength(2);
  });
});


describe("allocateRingMb", () => {
  it("делит общий бюджет и не опускается ниже 32 МБ", () => {
    expect(allocateRingMb(256, 2)).toBe(128);
    expect(allocateRingMb(256, 3)).toBe(85);
    expect(allocateRingMb(256, 20)).toBe(32);
    expect(allocateRingMb(64, 0)).toBe(64);
  });
});
