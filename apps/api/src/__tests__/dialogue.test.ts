import { describe, expect, it } from "vitest";

import { analyzeDialogue } from "../dialogue.js";

describe("analyzeDialogue", () => {
  it("считает реплики, приветствие, upsell и конфликт", () => {
    const analysis = analyzeDialogue([
      { start_ms: 0, end_ms: 1000, text: "Здравствуйте, что будете?", speaker: "staff" },
      { start_ms: 1000, end_ms: 2000, text: "Латте, пожалуйста. Добавьте сироп?", speaker: "customer" },
      { start_ms: 2000, end_ms: 3000, text: "Долго ждать, это ошибка", speaker: "customer" },
    ]);
    expect(analysis.metrics.turns).toBe(3);
    expect(analysis.metrics.questions).toBe(2);
    expect(analysis.metrics.greeting).toBe(true);
    expect(analysis.metrics.upsell).toBe(true);
    expect(analysis.metrics.conflict).toBe(true);
    expect(analysis.metrics.speakers).toEqual(["staff", "customer"]);
    expect(analysis.evidence).toHaveLength(3);
  });
});
