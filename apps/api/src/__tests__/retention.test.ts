import { describe, expect, it } from "vitest";

import { expiredRows } from "../retention.js";

const now = Date.parse("2026-06-01T00:00:00Z");

describe("expiredRows", () => {
  it("политика 0 дней означает «хранить бессрочно»", () => {
    expect(expiredRows([{ id: "a", imported_at: "2020-01-01T00:00:00Z" }], 0, now)).toEqual([]);
  });

  it("выбирает старые видео и клипы по своей дате", () => {
    const rows = [
      { id: "old", imported_at: "2026-01-01T00:00:00Z" },
      { id: "new", imported_at: "2026-05-30T00:00:00Z" },
      { id: "no-date" },
    ];
    expect(expiredRows(rows, 30, now).map((r) => r.id)).toEqual(["old"]);
    expect(expiredRows([{ id: "c", created_at: "2026-01-01T00:00:00Z" }], 30, now)).toHaveLength(1);
  });
});
