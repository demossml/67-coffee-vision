import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { appendLog, rotateIfNeeded, shouldRotate } from "../logger.js";

describe("logger", () => {
  it("решает, когда ротировать", () => {
    expect(shouldRotate(10, 100)).toBe(false);
    expect(shouldRotate(100, 100)).toBe(true);
    expect(shouldRotate(Number.NaN, 100)).toBe(false);
  });

  it("переименовывает переросший файл в .1", () => {
    const dir = mkdtempSync(join(tmpdir(), "cv-log-"));
    const file = join(dir, "api.log");
    writeFileSync(file, "x".repeat(50));
    expect(rotateIfNeeded(file, 10)).toBe(true);
    expect(existsSync(file)).toBe(false);
    expect(readFileSync(`${file}.1`, "utf8")).toHaveLength(50);
  });

  it("пишет JSON-строки и не падает на плохом пути", () => {
    const dir = mkdtempSync(join(tmpdir(), "cv-log-"));
    const file = join(dir, "nested", "api.log");
    appendLog(file, "error", "boom", { code: 500 });
    const line = JSON.parse(readFileSync(file, "utf8").trim()) as Record<string, unknown>;
    expect(line).toMatchObject({ level: "error", message: "boom", code: 500 });
    expect(() => appendLog("/dev/null/nope/api.log", "info", "x")).not.toThrow();
  });
});
