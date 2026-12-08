/** Локальный MetaStore на SQLite (node:sqlite). Схема совместима с прежней. */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { DEFAULT_CLASSES } from "@67coffee/shared";

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  source_id INTEGER,
  camera_id INTEGER,
  filename TEXT NOT NULL,
  path_key TEXT NOT NULL,
  sha256 TEXT,
  duration_ms INTEGER,
  width INTEGER,
  height INTEGER,
  fps REAL,
  size_bytes INTEGER,
  recorded_at TEXT,
  imported_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'imported',
  error TEXT
);

CREATE TABLE IF NOT EXISTS annotations (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  track_id TEXT,
  camera_id INTEGER,
  class_id TEXT NOT NULL,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  confidence REAL,
  annotator TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed',
  version INTEGER NOT NULL DEFAULT 1,
  supersedes_id TEXT,
  created_at TEXT NOT NULL,
  CHECK (end_ms > start_ms),
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS annotation_history (
  id TEXT PRIMARY KEY,
  annotation_id TEXT NOT NULL,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  by_whom TEXT,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS action_classes (
  id TEXT PRIMARY KEY,
  parent_id TEXT,
  name_ru TEXT NOT NULL,
  key TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS models (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  vendor TEXT,
  source_url TEXT,
  task TEXT NOT NULL,
  format TEXT NOT NULL,
  architecture TEXT,
  license TEXT,
  sha256 TEXT,
  input_spec_json TEXT,
  output_spec_json TEXT,
  resources_json TEXT,
  installed_at TEXT,
  status TEXT NOT NULL DEFAULT 'available',
  metrics_json TEXT,
  manifest_json TEXT,
  path_key TEXT
);

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  task TEXT NOT NULL DEFAULT 'action_recognition',
  created_at TEXT NOT NULL,
  split_policy_json TEXT,
  stats_json TEXT,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS dataset_items (
  dataset_id TEXT NOT NULL,
  annotation_id TEXT NOT NULL,
  split TEXT NOT NULL,
  PRIMARY KEY (dataset_id, annotation_id),
  FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE,
  FOREIGN KEY (annotation_id) REFERENCES annotations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY,
  dataset_id TEXT,
  base_model_id TEXT,
  algorithm TEXT,
  params_json TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  started_at TEXT,
  finished_at TEXT,
  log_key TEXT,
  metrics_json TEXT,
  result_model_id TEXT
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  video_id TEXT,
  camera_id INTEGER,
  track_id TEXT,
  type TEXT NOT NULL,
  start_ms INTEGER,
  ts_utc TEXT,
  duration_ms INTEGER,
  confidence REAL,
  status TEXT NOT NULL DEFAULT 'detected',
  model_id TEXT,
  model_version TEXT,
  payload_json TEXT
);

CREATE TABLE IF NOT EXISTS zones (
  id TEXT PRIMARY KEY,
  camera_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  purpose TEXT,
  polygon_json TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  progress REAL NOT NULL DEFAULT 0,
  message TEXT,
  payload_json TEXT,
  result_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

export type Row = Record<string, unknown>;

export function newId(prefix = ""): string {
  return prefix + randomUUID().replace(/-/g, "").slice(0, 16);
}

export function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

export class Db {
  private conn: DatabaseSync;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.conn = new DatabaseSync(path);
    this.conn.exec(SCHEMA);
    this.seedClasses();
    this.seedPoseModel();
  }

  close(): void {
    this.conn.close();
  }

  private seedClasses(): void {
    const count = this.one<{ c: number }>("SELECT COUNT(*) AS c FROM action_classes");
    if (count && count.c > 0) return;
    const stmt = this.conn.prepare(
      "INSERT INTO action_classes (id, parent_id, name_ru, key, color, sort) VALUES (?,?,?,?,?,?)",
    );
    for (const c of DEFAULT_CLASSES) {
      stmt.run(c.id, c.parentId, c.nameRu, c.key, c.color, c.sort);
    }
  }

  private seedPoseModel(): void {
    const row = this.one<{ c: number }>(
      "SELECT COUNT(*) AS c FROM models WHERE id=?",
      "mediapipe-pose-lite",
    );
    if (row && row.c > 0) return;
    this.run(
      `INSERT INTO models (id, name, version, vendor, task, format, architecture, license, status, path_key, installed_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      "mediapipe-pose-lite",
      "MediaPipe Pose Landmarker Lite",
      "1.0.0",
      "Google",
      "pose_estimation",
      "mediapipe_task",
      "BlazePose",
      "Apache-2.0",
      "active",
      "models/pose_landmarker_lite.task",
      nowIso(),
    );
  }

  // ---- generic helpers ----
  rows<T = Row>(sql: string, ...args: unknown[]): T[] {
    return this.conn.prepare(sql).all(...(args as never[])) as T[];
  }

  one<T = Row>(sql: string, ...args: unknown[]): T | undefined {
    return this.conn.prepare(sql).get(...(args as never[])) as T | undefined;
  }

  run(sql: string, ...args: unknown[]): void {
    this.conn.prepare(sql).run(...(args as never[]));
  }

  // ---- videos ----
  insertVideo(row: Row): Row {
    const id = (row.id as string) ?? newId("vid_");
    this.run(
      `INSERT INTO videos (id, source_id, camera_id, filename, path_key, sha256, duration_ms,
         width, height, fps, size_bytes, recorded_at, imported_at, status, error)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      row.source_id ?? null,
      row.camera_id ?? null,
      row.filename,
      row.path_key,
      row.sha256 ?? null,
      row.duration_ms ?? null,
      row.width ?? null,
      row.height ?? null,
      row.fps ?? null,
      row.size_bytes ?? null,
      row.recorded_at ?? null,
      row.imported_at ?? nowIso(),
      row.status ?? "imported",
      row.error ?? null,
    );
    return this.getVideo(id)!;
  }

  listVideos(): Row[] {
    return this.rows("SELECT * FROM videos ORDER BY imported_at DESC");
  }

  getVideo(id: string): Row | undefined {
    return this.one("SELECT * FROM videos WHERE id=?", id);
  }

  updateVideo(id: string, fields: Row): Row | undefined {
    const keys = Object.keys(fields);
    if (keys.length === 0) return this.getVideo(id);
    const cols = keys.map((k) => `${k}=?`).join(", ");
    this.run(`UPDATE videos SET ${cols} WHERE id=?`, ...keys.map((k) => fields[k]), id);
    return this.getVideo(id);
  }

  deleteVideo(id: string): void {
    const row = this.one<{ c: number }>(
      "SELECT COUNT(*) AS c FROM annotations WHERE video_id=?",
      id,
    );
    if (row && row.c > 0) {
      throw new Error("У видео есть разметка — сначала удалите аннотации");
    }
    this.run("DELETE FROM videos WHERE id=?", id);
  }

  // ---- annotations ----
  insertAnnotation(row: Row): Row {
    const id = (row.id as string) ?? newId("ann_");
    const created = (row.created_at as string) ?? nowIso();
    this.run(
      `INSERT INTO annotations (id, video_id, track_id, camera_id, class_id, start_ms, end_ms,
         source, confidence, annotator, status, version, supersedes_id, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      row.video_id,
      row.track_id ?? null,
      row.camera_id ?? null,
      row.class_id,
      row.start_ms,
      row.end_ms,
      row.source ?? "manual",
      row.confidence ?? null,
      row.annotator ?? null,
      row.status ?? "confirmed",
      row.version ?? 1,
      row.supersedes_id ?? null,
      created,
    );
    this.run(
      `INSERT INTO annotation_history (id, annotation_id, action, before_json, after_json, by_whom, at)
       VALUES (?,?,?,?,?,?,?)`,
      newId("hist_"),
      id,
      "create",
      null,
      JSON.stringify(row),
      row.annotator ?? null,
      created,
    );
    return this.getAnnotation(id)!;
  }

  listAnnotations(videoId?: string): Row[] {
    if (videoId) {
      return this.rows("SELECT * FROM annotations WHERE video_id=? ORDER BY start_ms", videoId);
    }
    return this.rows("SELECT * FROM annotations ORDER BY created_at DESC");
  }

  getAnnotation(id: string): Row | undefined {
    return this.one("SELECT * FROM annotations WHERE id=?", id);
  }

  updateAnnotation(id: string, fields: Row): Row | undefined {
    const before = this.getAnnotation(id);
    if (!before) return undefined;
    const keys = Object.keys(fields);
    if (keys.length === 0) return before;
    const cols = keys.map((k) => `${k}=?`).join(", ");
    this.run(`UPDATE annotations SET ${cols} WHERE id=?`, ...keys.map((k) => fields[k]), id);
    const after = this.getAnnotation(id);
    this.run(
      `INSERT INTO annotation_history (id, annotation_id, action, before_json, after_json, by_whom, at)
       VALUES (?,?,?,?,?,?,?)`,
      newId("hist_"),
      id,
      "update",
      JSON.stringify(before),
      JSON.stringify(after),
      (fields.annotator as string) ?? null,
      nowIso(),
    );
    return after;
  }

  deleteAnnotation(id: string): boolean {
    const before = this.getAnnotation(id);
    if (!before) return false;
    this.run("DELETE FROM dataset_items WHERE annotation_id=?", id);
    this.run("DELETE FROM annotations WHERE id=?", id);
    this.run(
      `INSERT INTO annotation_history (id, annotation_id, action, before_json, after_json, by_whom, at)
       VALUES (?,?,?,?,?,?,?)`,
      newId("hist_"),
      id,
      "delete",
      JSON.stringify(before),
      null,
      null,
      nowIso(),
    );
    return true;
  }

  listClasses(includeArchived = false): Row[] {
    return includeArchived
      ? this.rows("SELECT * FROM action_classes ORDER BY sort")
      : this.rows("SELECT * FROM action_classes WHERE archived=0 ORDER BY sort");
  }

  // ---- models ----
  listModels(): Row[] {
    return this.rows("SELECT * FROM models ORDER BY installed_at DESC");
  }

  getModel(id: string): Row | undefined {
    return this.one("SELECT * FROM models WHERE id=?", id);
  }

  upsertModel(row: Row): Row {
    const existing = this.getModel(row.id as string);
    if (existing) {
      const fields: Row = { ...row };
      delete fields.id;
      const keys = Object.keys(fields);
      if (keys.length > 0) {
        const cols = keys.map((k) => `${k}=?`).join(", ");
        this.run(`UPDATE models SET ${cols} WHERE id=?`, ...keys.map((k) => fields[k]), row.id);
      }
    } else {
      this.run(
        `INSERT INTO models (id, name, version, vendor, source_url, task, format, architecture,
           license, sha256, status, path_key, installed_at, metrics_json, manifest_json)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        row.id,
        row.name,
        row.version ?? "0.0.1",
        row.vendor ?? null,
        row.source_url ?? null,
        row.task,
        row.format ?? "unknown",
        row.architecture ?? null,
        row.license ?? null,
        row.sha256 ?? null,
        row.status ?? "available",
        row.path_key ?? null,
        row.installed_at ?? nowIso(),
        row.metrics_json ?? null,
        row.manifest_json ?? null,
      );
    }
    return this.getModel(row.id as string)!;
  }

  // ---- datasets ----
  insertDataset(row: Row): Row {
    const id = (row.id as string) ?? newId("ds_");
    this.run(
      `INSERT INTO datasets (id, name, task, created_at, split_policy_json, stats_json, version)
       VALUES (?,?,?,?,?,?,?)`,
      id,
      row.name,
      row.task ?? "action_recognition",
      row.created_at ?? nowIso(),
      row.split_policy_json ?? null,
      row.stats_json ?? null,
      row.version ?? 1,
    );
    return this.getDataset(id)!;
  }

  listDatasets(): Row[] {
    return this.rows("SELECT * FROM datasets ORDER BY created_at DESC");
  }

  getDataset(id: string): Row | undefined {
    return this.one("SELECT * FROM datasets WHERE id=?", id);
  }

  addDatasetItem(datasetId: string, annotationId: string, split: string): void {
    this.run(
      "INSERT OR REPLACE INTO dataset_items (dataset_id, annotation_id, split) VALUES (?,?,?)",
      datasetId,
      annotationId,
      split,
    );
  }

  listDatasetItems(datasetId: string): Row[] {
    return this.rows(
      `SELECT di.*, a.class_id, a.start_ms, a.end_ms, a.video_id
       FROM dataset_items di JOIN annotations a ON a.id=di.annotation_id
       WHERE di.dataset_id=?`,
      datasetId,
    );
  }

  // ---- experiments ----
  insertExperiment(row: Row): Row {
    const id = (row.id as string) ?? newId("exp_");
    this.run(
      `INSERT INTO experiments (id, dataset_id, base_model_id, algorithm, params_json, status,
         started_at, finished_at, log_key, metrics_json, result_model_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      row.dataset_id ?? null,
      row.base_model_id ?? null,
      row.algorithm ?? null,
      row.params_json ?? null,
      row.status ?? "pending",
      row.started_at ?? null,
      row.finished_at ?? null,
      row.log_key ?? null,
      row.metrics_json ?? null,
      row.result_model_id ?? null,
    );
    return this.getExperiment(id)!;
  }

  listExperiments(): Row[] {
    return this.rows(
      "SELECT * FROM experiments ORDER BY started_at DESC NULLS LAST, id DESC",
    );
  }

  getExperiment(id: string): Row | undefined {
    return this.one("SELECT * FROM experiments WHERE id=?", id);
  }

  updateExperiment(id: string, fields: Row): Row | undefined {
    const keys = Object.keys(fields);
    if (keys.length === 0) return this.getExperiment(id);
    const cols = keys.map((k) => `${k}=?`).join(", ");
    this.run(`UPDATE experiments SET ${cols} WHERE id=?`, ...keys.map((k) => fields[k]), id);
    return this.getExperiment(id);
  }

  // ---- events / zones ----
  listEvents(videoId?: string): Row[] {
    if (videoId) {
      return this.rows("SELECT * FROM events WHERE video_id=? ORDER BY start_ms", videoId);
    }
    return this.rows("SELECT * FROM events ORDER BY ts_utc DESC LIMIT 200");
  }

  insertEvent(row: Row): Row {
    const id = (row.id as string) ?? newId("evt_");
    this.run(
      `INSERT INTO events (id, video_id, camera_id, track_id, type, start_ms, ts_utc, duration_ms,
         confidence, status, model_id, model_version, payload_json)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      row.video_id ?? null,
      row.camera_id ?? null,
      row.track_id ?? null,
      row.type,
      row.start_ms ?? null,
      row.ts_utc ?? nowIso(),
      row.duration_ms ?? null,
      row.confidence ?? null,
      row.status ?? "detected",
      row.model_id ?? null,
      row.model_version ?? null,
      row.payload_json ?? null,
    );
    return this.one("SELECT * FROM events WHERE id=?", id)!;
  }

  listZones(cameraId?: number): Row[] {
    return cameraId !== undefined
      ? this.rows("SELECT * FROM zones WHERE camera_id=?", cameraId)
      : this.rows("SELECT * FROM zones");
  }

  upsertZone(row: Row): Row {
    const id = (row.id as string) ?? newId("zone_");
    const existing = this.one("SELECT id FROM zones WHERE id=?", id);
    if (existing) {
      this.run(
        "UPDATE zones SET name=?, purpose=?, polygon_json=?, version=version+1 WHERE id=?",
        row.name,
        row.purpose ?? null,
        row.polygon_json,
        id,
      );
    } else {
      this.run(
        "INSERT INTO zones (id, camera_id, name, purpose, polygon_json) VALUES (?,?,?,?,?)",
        id,
        row.camera_id,
        row.name,
        row.purpose ?? null,
        row.polygon_json,
      );
    }
    return this.one("SELECT * FROM zones WHERE id=?", id)!;
  }

  // ---- jobs ----
  insertJob(kind: string, payload: Row = {}): Row {
    const id = newId("job_");
    const ts = nowIso();
    this.run(
      `INSERT INTO jobs (id, kind, status, progress, message, payload_json, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      id,
      kind,
      "queued",
      0,
      null,
      JSON.stringify(payload),
      ts,
      ts,
    );
    return this.getJob(id)!;
  }

  getJob(id: string): Row | undefined {
    return this.one("SELECT * FROM jobs WHERE id=?", id);
  }

  listJobs(): Row[] {
    return this.rows("SELECT * FROM jobs ORDER BY created_at DESC LIMIT 100");
  }

  updateJob(id: string, fields: Row): Row | undefined {
    const all: Row = { ...fields, updated_at: nowIso() };
    const keys = Object.keys(all);
    const cols = keys.map((k) => `${k}=?`).join(", ");
    this.run(`UPDATE jobs SET ${cols} WHERE id=?`, ...keys.map((k) => all[k]), id);
    return this.getJob(id);
  }

  // ---- app settings ----
  getSettings(): Record<string, string> {
    const rows = this.rows<{ key: string; value: string }>(
      "SELECT key, value FROM app_settings",
    );
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  setSettings(values: Record<string, unknown>): void {
    const ts = nowIso();
    const stmt = this.conn.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?,?,?)
       ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`,
    );
    for (const [key, value] of Object.entries(values)) {
      stmt.run(key, String(value), ts);
    }
  }
}
