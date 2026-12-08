/** Простые SQL-миграции: schema_migrations + файлы migrations/*.sql. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";

import { REPO_ROOT } from "./python.js";

export const MIGRATIONS_DIR = join(REPO_ROOT, "apps", "api", "migrations");

export function runMigrations(conn: DatabaseSync, dir = MIGRATIONS_DIR): string[] {
  conn.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const applied: string[] = [];
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const check = conn.prepare("SELECT 1 AS ok FROM schema_migrations WHERE version=?");
  const record = conn.prepare(
    "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
  );
  for (const file of files) {
    if (check.get(file)) continue;
    conn.exec(readFileSync(join(dir, file), "utf8"));
    record.run(file, new Date().toISOString().replace(/\.\d{3}Z$/, "Z"));
    applied.push(file);
  }
  return applied;
}
