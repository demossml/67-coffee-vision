import { describe, expect, it } from "vitest";

import { classCoverage, splitByVideo } from "../datasets.js";

const items = [
  { id: "a1", video_id: "v1" },
  { id: "a2", video_id: "v1" },
  { id: "a3", video_id: "v2" },
  { id: "a4", video_id: "v3" },
  { id: "a5", video_id: "v4" },
];

describe("splitByVideo", () => {
  it("не разрывает видео между train и val", () => {
    const result = splitByVideo(items, 0.25);
    const byId = new Map(result.assignments.map((a) => [a.id, a.split]));
    expect(byId.get("a1")).toBe(byId.get("a2"));
    expect(result.stats.val_videos).toBe(1);
    expect(result.stats.train_videos).toBe(3);
    expect(result.stats.train + result.stats.val).toBe(items.length);
  });

  it("предупреждает про одно видео", () => {
    const result = splitByVideo([{ id: "a1", video_id: "v1" }]);
    expect(result.stats.val).toBe(0);
    expect(result.warnings.join(" ")).toContain("одно видео");
  });
});

describe("classCoverage", () => {
  it("считает покрытие и дисбаланс", () => {
    const coverage = classCoverage(
      [{ class_id: "c1" }, { class_id: "c1" }, { class_id: "c2" }],
      ["c1", "c2", "c3"],
    );
    expect(coverage.counts).toEqual({ c1: 2, c2: 1, c3: 0 });
    expect(coverage.missing).toEqual(["c3"]);
    expect(coverage.imbalance).toBe(2);
  });
});
