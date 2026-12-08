/** Источники камер: БД + разрешение URL по ссылке на env. */
import type { Config } from "./config.js";
import { nowIso, type Db, type Row } from "./db.js";

export interface SourceRow {
  id: number;
  name: string;
  url_ref: string;
  kind: string;
  enabled: number;
  created_at: string;
}

export function seedSources(db: Db, config: Config): void {
  const existing = db.rows<{ id: number }>("SELECT id FROM sources");
  if (existing.length > 0) return;
  for (const id of Object.keys(config.cameraUrls).map(Number)) {
    db.run(
      "INSERT OR IGNORE INTO sources (id, name, url_ref, kind, enabled, created_at) VALUES (?,?,?,?,?,?)",
      id,
      `Камера ${id}`,
      `CAMERA${id}_URL`,
      "rtsp",
      1,
      nowIso(),
    );
  }
}

export function listSources(db: Db): SourceRow[] {
  return db.rows<SourceRow>("SELECT * FROM sources ORDER BY id");
}

export function getSource(db: Db, id: number): SourceRow | undefined {
  return db.one<SourceRow>("SELECT * FROM sources WHERE id=?", id);
}

export function resolveSourceUrl(urlRef: string, config: Config): string | undefined {
  const fromEnv = process.env[urlRef];
  if (fromEnv) return fromEnv;
  const match = /CAMERA(\d+)_URL/.exec(urlRef);
  if (match) return config.cameraUrls[Number(match[1])];
  return undefined;
}

export function applySourcesToConfig(db: Db, config: Config): void {
  for (const source of listSources(db)) {
    if (!source.enabled) continue;
    const url = resolveSourceUrl(source.url_ref, config);
    if (url) config.cameraUrls[source.id] = url;
  }
}

export function insertSource(
  db: Db,
  row: { id?: number; name: string; url_ref: string; kind?: string },
): SourceRow {
  let id = row.id;
  if (id === undefined) {
    const max = db.one<{ m: number | null }>("SELECT MAX(id) AS m FROM sources");
    id = (max?.m ?? 0) + 1;
  }
  db.run(
    "INSERT INTO sources (id, name, url_ref, kind, enabled, created_at) VALUES (?,?,?,?,?,?)",
    id,
    row.name,
    row.url_ref,
    row.kind ?? "rtsp",
    1,
    nowIso(),
  );
  return getSource(db, id)!;
}

export function updateSource(
  db: Db,
  id: number,
  fields: { name?: string; enabled?: boolean },
): SourceRow | undefined {
  const keys: string[] = [];
  const values: unknown[] = [];
  if (fields.name !== undefined) {
    keys.push("name=?");
    values.push(fields.name);
  }
  if (fields.enabled !== undefined) {
    keys.push("enabled=?");
    values.push(fields.enabled ? 1 : 0);
  }
  if (keys.length > 0) {
    db.run(`UPDATE sources SET ${keys.join(", ")} WHERE id=?`, ...values, id);
  }
  return getSource(db, id);
}

export function deleteSource(db: Db, id: number): void {
  db.run("DELETE FROM sources WHERE id=?", id);
}

export function sourcesAsRows(db: Db): Row[] {
  return db.rows("SELECT * FROM sources ORDER BY id");
}
