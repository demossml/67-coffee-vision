/** Простое файловое логирование с ротацией по размеру (без внешних зависимостей). */
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { dirname } from "node:path";

export const MAX_LOG_BYTES = 5 * 1024 * 1024;

export function shouldRotate(size: number, maxBytes = MAX_LOG_BYTES): boolean {
  return Number.isFinite(size) && size >= maxBytes;
}

export function rotateIfNeeded(file: string, maxBytes = MAX_LOG_BYTES): boolean {
  if (!existsSync(file)) return false;
  const { size } = statSync(file);
  if (!shouldRotate(size, maxBytes)) return false;
  renameSync(file, `${file}.1`);
  return true;
}

export function appendLog(
  file: string,
  level: "info" | "warn" | "error",
  message: string,
  extra: Record<string, unknown> = {},
): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    rotateIfNeeded(file);
    appendFileSync(
      file,
      JSON.stringify({ ts: new Date().toISOString(), level, message, ...extra }) + "\n",
    );
  } catch {
    /* логирование не должно ронять API */
  }
}
