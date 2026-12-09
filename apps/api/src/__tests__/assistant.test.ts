import { describe, expect, it } from "vitest";

import { answerQuestion } from "../assistant.js";
import { Db } from "../db.js";

function makeDb() {
  return new Db(":memory:");
}

const now = new Date().toISOString();

describe("assistant v2", () => {
  it("отвечает по чекам и сверке", () => {
    const db = makeDb();
    const receipt = db.insertReceipt({ external_id: "r1", ts_utc: now, total: 250 });
    db.upsertReconciliation({
      receipt_id: receipt?.id,
      status: "uncertain",
      band: "low",
      reason: "несколько похожих событий",
    });
    const answer = answerQuestion(db, "Сколько чеков и что по сверке?");
    expect(answer.intent).toBe("pos");
    expect(answer.answer).toContain("1");
    expect(answer.metrics).toEqual(
      expect.arrayContaining([expect.objectContaining({ label: "Чеков", value: 1 })]),
    );
    expect(answer.limitations.join(" ")).toContain("не доказывает оплату");
  });

  it("без чеков честно говорит об этом", () => {
    const db = makeDb();
    const answer = answerQuestion(db, "Что с чеками?");
    expect(answer.intent).toBe("pos");
    expect(answer.answer).toContain("чеков нет");
    expect(answer.confidence).toBe("low");
  });

  it("отвечает по зонам и событиям", () => {
    const db = makeDb();
    db.upsertZone({ id: "z1", camera_id: 1, name: "Бар", polygon_json: "[[0,0],[1,0],[1,1]]" });
    db.insertEvent({ type: "zone_enter", camera_id: 1, ts_utc: now, payload_json: '{"zone_id":"z1"}' });
    const zones = answerQuestion(db, "Что по зонам?");
    expect(zones.intent).toBe("zones");
    expect(zones.answer).toContain("Бар");

    const top = answerQuestion(db, "Топ событий сегодня");
    expect(top.intent).toBe("top_events");
    expect(top.answer).toContain("zone_enter");
  });

  it("отвечает по сменам", () => {
    const db = makeDb();
    db.insertShift({ started_at: now });
    const answer = answerQuestion(db, "Сколько смен?");
    expect(answer.intent).toBe("shifts");
    expect(answer.answer).toContain("Открытая смена: да");
  });
});
