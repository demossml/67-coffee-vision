import { describe, expect, it } from "vitest";

import { parseReceipts } from "../pos_import.js";

describe("parseReceipts", () => {
  it("принимает массив и объект с receipts", () => {
    const list = parseReceipts({
      receipts: [{ external_id: "r1", ts_utc: "2026-01-01T10:00:00Z", total: 250 }],
    });
    expect(list).toHaveLength(1);
    expect(list[0].currency).toBe("RUB");
    expect(parseReceipts([{ external_id: "r2", ts_utc: "2026-01-01T10:00:00Z", total: 0 }])).toHaveLength(1);
  });

  it("отклоняет пустой список, дубликаты и плохие поля", () => {
    expect(() => parseReceipts([])).toThrow(/пуст/);
    expect(() =>
      parseReceipts([
        { external_id: "r1", ts_utc: "2026-01-01T10:00:00Z", total: 1 },
        { external_id: "r1", ts_utc: "2026-01-01T11:00:00Z", total: 2 },
      ]),
    ).toThrow(/duplicate/);
    expect(() => parseReceipts([{ external_id: "", ts_utc: "2026-01-01T10:00:00Z", total: 1 }])).toThrow();
    expect(() => parseReceipts([{ external_id: "r1", ts_utc: "not-a-date", total: 1 }])).toThrow(/ts_utc/);
    expect(() => parseReceipts([{ external_id: "r1", ts_utc: "2026-01-01T10:00:00Z", total: -5 }])).toThrow(/сумма/);
  });
});
