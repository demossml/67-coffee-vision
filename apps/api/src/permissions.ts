/** Матрица прав: что роль может менять. Чтение разрешено всем ролям. */
import type { Role } from "./auth.js";

export function canWrite(role: Role, method: string, path: string): boolean {
  if (role === "owner") return true;
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  if (role === "barista") return false;
  // manager: не меняет настройки видео/аналитики и не трогает PIN-ы
  if (method === "PATCH" && path.startsWith("/api/v1/settings")) return false;
  return true;
}
