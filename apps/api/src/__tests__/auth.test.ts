import { afterEach, describe, expect, it } from "vitest";

import { authEnabled, isPublicPath, readCookie, roleForPin, verifyToken, issueToken } from "../auth.js";

afterEach(() => {
  delete process.env.OWNER_PIN;
  delete process.env.BARISTA_PIN;
});

describe("auth", () => {
  it("без PIN-переменных доступ открыт", () => {
    expect(authEnabled()).toBe(false);
    expect(roleForPin("1234")).toBeNull();
  });

  it("определяет роль по PIN и проверяет подпись токена", () => {
    process.env.OWNER_PIN = "1111";
    process.env.BARISTA_PIN = "2222";
    expect(authEnabled()).toBe(true);
    expect(roleForPin("1111")).toBe("owner");
    expect(roleForPin("2222")).toBe("barista");
    expect(roleForPin("3333")).toBeNull();

    const token = issueToken("manager");
    expect(verifyToken(token)).toBe("manager");
    expect(verifyToken("broken")).toBeNull();
  });

  it("читает cookie", () => {
    expect(readCookie("a=1; cv_auth=abc; b=2")).toBe("abc");
    expect(readCookie(undefined)).toBeUndefined();
  });

  it("публичны только health, login и docs", () => {
    expect(isPublicPath("/api/v1/health")).toBe(true);
    expect(isPublicPath("/api/v1/auth/login")).toBe(true);
    expect(isPublicPath("/api/docs")).toBe(true);
    expect(isPublicPath("/api/v1/system")).toBe(false);
    expect(isPublicPath("/stream")).toBe(false);
  });
});
