import { describe, expect, it } from "vitest";

import { shouldRestartForMemory } from "../live.js";

describe("shouldRestartForMemory", () => {
  it("перезапускает только при превышении лимита", () => {
    expect(shouldRestartForMemory(900, 1500)).toBe(false);
    expect(shouldRestartForMemory(1501, 1500)).toBe(true);
  });

  it("лимит 0 или NaN отключает правило", () => {
    expect(shouldRestartForMemory(9999, 0)).toBe(false);
    expect(shouldRestartForMemory(Number.NaN, 1500)).toBe(false);
  });
});
