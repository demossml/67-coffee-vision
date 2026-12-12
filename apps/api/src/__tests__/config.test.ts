import { describe, expect, it } from "vitest";

import { Config } from "../config.js";

describe("Config.applyPersisted", () => {
  it("применяет boolean-настройки из snake_case", () => {
    const config = new Config();
    config.applyPersisted({
      hands_enabled: "0",
      hand_overlay: "0",
      pose_overlay: "0",
      show_points: "0",
    });
    expect(config.settings.handsEnabled).toBe(false);
    expect(config.settings.handOverlay).toBe(false);
    expect(config.settings.poseOverlay).toBe(false);
    expect(config.settings.showPoints).toBe(false);
  });
});
