/** Локальный MetaStore на SQLite (node:sqlite). Схема совместима с прежней. */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { DEFAULT_CLASSES } from "@edgevision/shared";

import { runMigrations } from "./migrate.js";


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
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.conn = new DatabaseSync(path);
    runMigrations(this.conn);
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

  countAnnotations(videoId: string): number {
    return this.one<{ c: number }>("SELECT COUNT(*) AS c FROM annotations WHERE video_id=?", videoId)?.c ?? 0;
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

  setEventStatus(id: string, status: string, note?: string | null): Row | undefined {
    const event = this.one("SELECT id, status FROM events WHERE id=?", id);
    if (!event) return undefined;
    this.run("UPDATE events SET status=? WHERE id=?", status, id);
    this.run(
      "INSERT INTO event_history (event_id, status, note, changed_at) VALUES (?,?,?,?)",
      id,
      status,
      note ?? null,
      nowIso(),
    );
    return this.one("SELECT * FROM events WHERE id=?", id);
  }

  listEventHistory(eventId: string): Row[] {
    return this.rows(
      "SELECT * FROM event_history WHERE event_id=? ORDER BY id ASC",
      eventId,
    );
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

  insertInteraction(row: Row): Row {
    const id = String(row.id ?? newId("int_"));
    this.run(
      `INSERT INTO interaction_events (id, camera_id, object_id, label, type, status, confidence, ts_ms, from_json, to_json, states_json, fid, fid_before, fid_after, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, row.camera_id, row.object_id, row.label, row.type, row.status,
      row.confidence ?? null, row.ts_ms, JSON.stringify(row.from ?? null), JSON.stringify(row.to ?? null),
      JSON.stringify(row.states ?? []), row.fid ?? null, row.fid_before ?? null, row.fid_after ?? null, nowIso(),
    );
    return this.one("SELECT * FROM interaction_events WHERE id=?", id)!;
  }

  listInteractions(cameraId?: number, limit = 200): Row[] {
    return cameraId !== undefined
      ? this.rows("SELECT * FROM interaction_events WHERE camera_id=? ORDER BY ts_ms DESC LIMIT ?", cameraId, limit)
      : this.rows("SELECT * FROM interaction_events ORDER BY ts_ms DESC LIMIT ?", limit);
  }

  insertMirage(row: Row): Row {
    const id = String(row.id ?? newId("mir_"));
    this.run(
      `INSERT INTO mirage_observations (id, camera_id, fid, ts_ms, inference_ms, init_ms, sections, result_json, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      id, row.camera_id, row.fid ?? null, row.ts_ms, row.inference_ms ?? null, row.init_ms ?? null,
      row.sections ?? null, JSON.stringify(row.result ?? null), nowIso(),
    );
    return this.one("SELECT * FROM mirage_observations WHERE id=?", id)!;
  }

  listMirage(cameraId?: number, limit = 100): Row[] {
    return cameraId !== undefined
      ? this.rows("SELECT * FROM mirage_observations WHERE camera_id=? ORDER BY ts_ms DESC LIMIT ?", cameraId, limit)
      : this.rows("SELECT * FROM mirage_observations ORDER BY ts_ms DESC LIMIT ?", limit);
  }

  insertMarker(row: Row): Row {
    const id = String(row.id ?? newId("mrk_"));
    this.run(
      `INSERT INTO markers (id, camera_id, ts_ms, end_ts_ms, fid, kind, class_id, track_id, note, source, event_id, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, row.camera_id, row.ts_ms, row.end_ts_ms ?? null, row.fid ?? null, row.kind,
      row.class_id ?? null, row.track_id ?? null, row.note ?? null,
      row.source ?? "human", row.event_id ?? null, nowIso(),
    );
    return this.one("SELECT * FROM markers WHERE id=?", id)!;
  }

  listMarkers(cameraId?: number): Row[] {
    return cameraId !== undefined
      ? this.rows("SELECT * FROM markers WHERE camera_id=? ORDER BY ts_ms DESC LIMIT 200", cameraId)
      : this.rows("SELECT * FROM markers ORDER BY ts_ms DESC LIMIT 200");
  }

  insertCapture(row: Row): Row {
    const id = String(row.id ?? newId("cap_"));
    this.run(
      `INSERT INTO captures (id, camera_id, kind, t0_ms, t1_ms, fps, width, height, frame_count,
         mp4_key, meta_key, bytes, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, row.camera_id, row.kind, row.t0_ms, row.t1_ms ?? null, row.fps ?? null,
      row.width ?? null, row.height ?? null, row.frame_count ?? null, row.mp4_key ?? null,
      row.meta_key ?? null, row.bytes ?? null, row.status ?? "ready", nowIso(),
    );
    return this.one("SELECT * FROM captures WHERE id=?", id)!;
  }

  getCapture(id: string): Row | undefined {
    return this.one("SELECT * FROM captures WHERE id=?", id);
  }

  deleteCapture(id: string): void {
    this.run("DELETE FROM captures WHERE id=?", id);
  }

  listCaptures(cameraId?: number): Row[] {
    return cameraId !== undefined
      ? this.rows("SELECT * FROM captures WHERE camera_id=? ORDER BY t0_ms DESC LIMIT 200", cameraId)
      : this.rows("SELECT * FROM captures ORDER BY t0_ms DESC LIMIT 200");
  }

  upsertTrack(cameraId: number, trackKey: string, bbox: number[]): void {
    const id = `${cameraId}:${trackKey}`;
    const ts = nowIso();
    this.run(
      `INSERT INTO tracks (id, camera_id, track_key, first_seen, last_seen, bbox_json, state)
       VALUES (?,?,?,?,?,?,'active')
       ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen, bbox_json=excluded.bbox_json, state='active'`,
      id,
      cameraId,
      trackKey,
      ts,
      ts,
      JSON.stringify(bbox),
    );
  }

  upsertReconciliation(row: Row): Row {
    const id = String(row.id ?? newId("rec_"));
    const ts = nowIso();
    const existing = this.one("SELECT id FROM reconciliations WHERE receipt_id=?", row.receipt_id);
    if (existing) {
      this.run(
        "UPDATE reconciliations SET event_id=?, status=?, band=?, reason=?, updated_at=? WHERE receipt_id=?",
        row.event_id ?? null,
        row.status,
        row.band,
        row.reason ?? null,
        ts,
        row.receipt_id,
      );
      return this.one("SELECT * FROM reconciliations WHERE receipt_id=?", row.receipt_id)!;
    }
    this.run(
      `INSERT INTO reconciliations (id, receipt_id, event_id, status, band, reason, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      id,
      row.receipt_id,
      row.event_id ?? null,
      row.status,
      row.band,
      row.reason ?? null,
      ts,
      ts,
    );
    return this.one("SELECT * FROM reconciliations WHERE id=?", id)!;
  }

  listReconciliations(): Row[] {
    return this.rows(`
      SELECT r.*, rc.external_id, rc.ts_utc AS receipt_ts, rc.total, rc.currency,
             e.type AS event_type, e.ts_utc AS event_ts, e.duration_ms AS event_duration_ms
      FROM reconciliations r
      LEFT JOIN receipts rc ON rc.id = r.receipt_id
      LEFT JOIN events e ON e.id = r.event_id
      ORDER BY rc.ts_utc DESC
      LIMIT 300
    `);
  }

  getReconciliation(id: string): Row | undefined {
    return this.one("SELECT * FROM reconciliations WHERE id=?", id);
  }

  insertShift(row: Row): Row {
    const id = String(row.id ?? newId("shift_"));
    this.run(
      "INSERT INTO shifts (id, started_at, ended_at, note, source) VALUES (?,?,?,?,?)",
      id,
      row.started_at ?? nowIso(),
      row.ended_at ?? null,
      row.note ?? null,
      row.source ?? "manual",
    );
    return this.one("SELECT * FROM shifts WHERE id=?", id)!;
  }

  listShifts(): Row[] {
    return this.rows("SELECT * FROM shifts ORDER BY started_at DESC LIMIT 200");
  }

  getShift(id: string): Row | undefined {
    return this.one("SELECT * FROM shifts WHERE id=?", id);
  }

  closeShift(id: string, endedAt: string, note?: string | null): Row | undefined {
    this.run(
      "UPDATE shifts SET ended_at=?, note=COALESCE(?, note) WHERE id=?",
      endedAt,
      note ?? null,
      id,
    );
    return this.getShift(id);
  }

  insertAlert(row: Row): Row | null {
    const existing = this.one(
      "SELECT id FROM alerts WHERE dedupe_key=? AND status='open'",
      row.dedupe_key,
    );
    if (existing) return null;
    const id = String(row.id ?? newId("alert_"));
    this.run(
      `INSERT INTO alerts (id, kind, severity, message, dedupe_key, status, payload_json, created_at)
       VALUES (?,?,?,?,?,'open',?,?)`,
      id,
      row.kind,
      row.severity ?? "warn",
      row.message,
      row.dedupe_key,
      row.payload_json ?? null,
      nowIso(),
    );
    return this.one("SELECT * FROM alerts WHERE id=?", id)!;
  }

  listAlerts(status?: string): Row[] {
    return status
      ? this.rows("SELECT * FROM alerts WHERE status=? ORDER BY created_at DESC LIMIT 200", status)
      : this.rows("SELECT * FROM alerts ORDER BY created_at DESC LIMIT 200");
  }

  ackAlert(id: string): Row | undefined {
    this.run("UPDATE alerts SET status='acked', acked_at=? WHERE id=?", nowIso(), id);
    return this.one("SELECT * FROM alerts WHERE id=?", id);
  }

  insertReceipt(row: Row): Row | null {
    const id = String(row.id ?? newId("rcpt_"));
    const existing = this.one("SELECT id FROM receipts WHERE external_id=?", row.external_id);
    if (existing) return null;
    this.run(
      `INSERT INTO receipts (id, external_id, ts_utc, total, currency, source, payload_json, imported_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      id,
      row.external_id,
      row.ts_utc,
      row.total,
      row.currency ?? "RUB",
      row.source ?? "manual",
      row.payload_json ?? null,
      nowIso(),
    );
    return this.one("SELECT * FROM receipts WHERE id=?", id)!;
  }

  listReceipts(limit = 200): Row[] {
    return this.rows("SELECT * FROM receipts ORDER BY ts_utc DESC LIMIT ?", limit);
  }

  insertClip(row: Row): Row {
    const id = String(row.id ?? newId("clip_"));
    this.run(
      `INSERT INTO clips (id, event_id, video_id, path_key, start_ms, end_ms, created_at)
       VALUES (?,?,?,?,?,?,?)`,
      id,
      row.event_id ?? null,
      row.video_id,
      row.path_key,
      row.start_ms,
      row.end_ms,
      nowIso(),
    );
    return this.one("SELECT * FROM clips WHERE id=?", id)!;
  }

  listClips(eventId?: string): Row[] {
    return eventId !== undefined
      ? this.rows("SELECT * FROM clips WHERE event_id=? ORDER BY created_at DESC", eventId)
      : this.rows("SELECT * FROM clips ORDER BY created_at DESC LIMIT 200");
  }

  getClip(id: string): Row | undefined {
    return this.one("SELECT * FROM clips WHERE id=?", id);
  }

  deleteClip(id: string): void {
    this.run("DELETE FROM clips WHERE id=?", id);
  }

  listTracks(cameraId?: number): Row[] {
    return cameraId !== undefined
      ? this.rows("SELECT * FROM tracks WHERE camera_id=? ORDER BY last_seen DESC LIMIT 200", cameraId)
      : this.rows("SELECT * FROM tracks ORDER BY last_seen DESC LIMIT 200");
  }

  deleteZone(id: string): void {
    this.run("DELETE FROM zones WHERE id=?", id);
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
