import { describe, expect, it } from "vitest";

import { intervalStats, summarizeReconciliation } from "../reports.js";

describe("intervalStats", () => {
  it("считает медиану и p90", () => {
    const stats = intervalStats([10, 20, 30, 40, 50]);
    expect(stats).toEqual({ count: 5, medianMs: 30, p90Ms: 50 });
  });

  it("игнорирует отрицательные и пустые значения", () => {
    expect(intervalStats([-5, Number.NaN])).toEqual({ count: 0, medianMs: null, p90Ms: null });
  });
});

describe("summarizeReconciliation", () => {
  it("разбивает по статусам и считает интервалы присутствия", () => {
    const summary = summarizeReconciliation([
      {
        status: "matched",
        receipt_ts: "2026-01-01T10:10:00Z",
        event_ts: "2026-01-01T10:08:00Z",
        event_duration_ms: 120_000,
      },
      { status: "unmatched" },
      { status: "matched", receipt_ts: "2026-01-01T10:20:00Z", event_ts: "2026-01-01T10:18:00Z", event_duration_ms: 60_000 },
    ]);
    expect(summary.total).toBe(3);
    expect(summary.byStatus).toEqual({ matched: 2, unmatched: 1 });
    expect(summary.presence.count).toBe(2);
    expect(summary.presence.medianMs).toBe(60_000);
    expect(summary.receiptToPresenceStart.count).toBe(2);
    expect(summary.note).toContain("не оценка сотрудника");
  });
});
