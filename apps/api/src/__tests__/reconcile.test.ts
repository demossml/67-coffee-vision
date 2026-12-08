import { describe, expect, it } from "vitest";

import { suggestMatch } from "../reconcile.js";

const receipt = { id: "r1", ts_utc: "2026-01-01T10:10:00Z" };

describe("suggestMatch", () => {
  it("без событий возвращает unmatched", () => {
    const result = suggestMatch(receipt, []);
    expect(result).toMatchObject({ status: "unmatched", eventId: null, band: "low" });
  });

  it("событие рядом даёт matched и band medium", () => {
    const result = suggestMatch(receipt, [
      { id: "e1", type: "zone_enter", ts_utc: "2026-01-01T10:08:00Z" },
    ]);
    expect(result).toMatchObject({ status: "matched", eventId: "e1", band: "medium" });
  });

  it("два похожих события дают uncertain", () => {
    const result = suggestMatch(receipt, [
      { id: "e1", type: "zone_enter", ts_utc: "2026-01-01T10:08:00Z" },
      { id: "e2", type: "zone_enter", ts_utc: "2026-01-01T10:08:20Z" },
    ]);
    expect(result.status).toBe("uncertain");
    expect(result.band).toBe("low");
  });

  it("игнорирует события вне окна и неподходящие типы", () => {
    const result = suggestMatch(receipt, [
      { id: "e1", type: "zone_enter", ts_utc: "2026-01-01T09:00:00Z" },
      { id: "e2", type: "zone_exit", ts_utc: "2026-01-01T10:09:00Z" },
    ]);
    expect(result.eventId).toBe("e2");
    const unrelated = suggestMatch(receipt, [
      { id: "e3", type: "manual_note", ts_utc: "2026-01-01T10:09:00Z" },
    ]);
    expect(unrelated.status).toBe("unmatched");
  });

  it("предпочитает zone_dwell событию входа", () => {
    const result = suggestMatch(receipt, [
      { id: "enter", type: "zone_enter", ts_utc: "2026-01-01T10:09:30Z" },
      { id: "dwell", type: "zone_dwell", ts_utc: "2026-01-01T10:05:00Z" },
    ]);
    expect(result.eventId).toBe("dwell");
    expect(result.status).toBe("matched");
  });
});
