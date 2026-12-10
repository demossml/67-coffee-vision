import { describe, expect, it } from "vitest";

import { parseToolOutput } from "../mirage.js";

describe("parseToolOutput", () => {
  it("читает успешный JSON из последней строки", () => {
    const stdout = [
      "downloading weights...",
      JSON.stringify({ ok: true, init_ms: 10, inference_ms: 87, result: { scene: { setting: "room" } } }),
    ].join("\n");
    const parsed = parseToolOutput(stdout);
    expect(parsed.ok).toBe(true);
    expect(parsed.inference_ms).toBe(87);
    expect(parsed.result).toEqual({ scene: { setting: "room" } });
  });

  it("возвращает ошибку инструмента", () => {
    const parsed = parseToolOutput(JSON.stringify({ ok: false, error: "нет модели" }));
    expect(parsed).toEqual({ ok: false, error: "нет модели" });
  });

  it("не падает на пустом выводе и мусоре", () => {
    expect(parseToolOutput("").ok).toBe(false);
    expect(parseToolOutput("no json here").ok).toBe(false);
  });
});
