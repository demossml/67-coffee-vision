/** Локальный PIN-доступ: роли owner/manager/barista, сессия в подписанной cookie. */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type Role = "owner" | "manager" | "barista";

let secret: string | null = null;
const COOKIE = "cv_auth";

function authSecret(): string {
  if (!secret) secret = process.env.AUTH_SECRET || randomBytes(32).toString("hex");
  return secret;
}

export function configuredPins(): Partial<Record<Role, string>> {
  return {
    owner: process.env.OWNER_PIN,
    manager: process.env.MANAGER_PIN,
    barista: process.env.BARISTA_PIN,
  };
}

export function authEnabled(): boolean {
  return Object.values(configuredPins()).some((pin) => Boolean(pin));
}

function pinMatches(expected: string, actual: string): boolean {
  const a = createHash("sha256").update(expected).digest();
  const b = createHash("sha256").update(actual).digest();
  return timingSafeEqual(a, b);
}

export function roleForPin(pin: string): Role | null {
  for (const [role, value] of Object.entries(configuredPins())) {
    if (value && pinMatches(value, pin)) return role as Role;
  }
  return null;
}

function sign(role: Role): string {
  const payload = `${role}.${Date.now()}`;
  const mac = createHmac("sha256", authSecret()).update(payload).digest("hex");
  return Buffer.from(`${payload}.${mac}`).toString("base64url");
}

export function issueToken(role: Role): string {
  return sign(role);
}

export function verifyToken(token: string | undefined): Role | null {
  if (!token) return null;
  let decoded: string;
  try {
    decoded = Buffer.from(token, "base64url").toString("utf8");
  } catch {
    return null;
  }
  const parts = decoded.split(".");
  if (parts.length !== 3) return null;
  const [role, issued, mac] = parts;
  if (!["owner", "manager", "barista"].includes(role)) return null;
  const expected = createHmac("sha256", authSecret()).update(`${role}.${issued}`).digest("hex");
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (Date.now() - Number(issued) > 86_400_000) return null;
  return role as Role;
}

export function readCookie(header: string | undefined, name = COOKIE): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

export function authCookie(token: string, secure = false): string {
  return `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${secure ? "; Secure" : ""}`;
}

export function isPublicPath(path: string): boolean {
  return (
    path === "/api/v1/health" ||
    path === "/api/v1/auth/login" ||
    path.startsWith("/api/docs")
  );
}

export function forbiddenFor(role: Role, path: string): boolean {
  if (role !== "barista") return false;
  return path.startsWith("/api/v1/metrics") || path.startsWith("/api/v1/reports/");
}
