import { describe, expect, it } from "vitest";

import { canWrite } from "../permissions.js";

describe("canWrite", () => {
  it("owner может всё", () => {
    expect(canWrite("owner", "PATCH", "/api/v1/settings")).toBe(true);
    expect(canWrite("owner", "POST", "/api/v1/shifts")).toBe(true);
  });

  it("barista только читает", () => {
    expect(canWrite("barista", "GET", "/api/v1/events")).toBe(true);
    expect(canWrite("barista", "POST", "/api/v1/shifts")).toBe(false);
    expect(canWrite("barista", "PATCH", "/api/v1/events/x")).toBe(false);
  });

  it("manager не меняет настройки", () => {
    expect(canWrite("manager", "PATCH", "/api/v1/settings")).toBe(false);
    expect(canWrite("manager", "POST", "/api/v1/reconciliations/run")).toBe(true);
  });
});
