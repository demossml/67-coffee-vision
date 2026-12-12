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
    // PRAGMA из 001 выполняется только при первой миграции; на существующей БД задаём явно.
    this.conn.exec("PRAGMA foreign_keys = ON");
    runMigrations(this.conn);
    this.seedClasses();
    this.seedPoseModel();
    this.closeStaleSessions();
  }

  private closeStaleSessions(): void {
    this.run(
      `UPDATE activity_windows SET ended_ms=COALESCE(ended_ms, started_ms), status='stale'
       WHERE ended_ms IS NULL`,
    );
    this.run(
      `UPDATE audio_sessions SET t1_wall_ms=COALESCE(t1_wall_ms, t0_wall_ms), status='interrupted'
       WHERE status='recording'`,
    );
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

  countDatasetItemsForAnnotation(annotationId: string): number {
    return (
      this.one<{ c: number }>(
        "SELECT COUNT(*) AS c FROM dataset_items WHERE annotation_id=?",
        annotationId,
      )?.c ?? 0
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
        "UPDATE zones SET name=?, purpose=?, audio_trigger=?, polygon_json=?, version=version+1 WHERE id=?",
        row.name,
        row.purpose ?? null,
        row.audio_trigger ? 1 : 0,
        row.polygon_json,
        id,
      );
    } else {
      this.run(
        "INSERT INTO zones (id, camera_id, name, purpose, audio_trigger, polygon_json) VALUES (?,?,?,?,?,?)",
        id,
        row.camera_id,
        row.name,
        row.purpose ?? null,
        row.audio_trigger ? 1 : 0,
        row.polygon_json,
      );
    }
    return this.one("SELECT * FROM zones WHERE id=?", id)!;
  }

  insertInteraction(row: Row): Row {
    const id = String(row.id ?? newId("int_"));
    this.run(
      `INSERT INTO interaction_events (id, camera_id, object_id, label, type, status, confidence, ts_ms,
         from_json, to_json, states_json, fid, fid_before, fid_after, zone_id, evidence_key, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, row.camera_id, row.object_id, row.label, row.type, row.status,
      row.confidence ?? null, row.ts_ms, JSON.stringify(row.from ?? null), JSON.stringify(row.to ?? null),
      JSON.stringify(row.states ?? []), row.fid ?? null, row.fid_before ?? null, row.fid_after ?? null,
      row.zone_id ?? null, row.evidence_key ?? null, nowIso(),
    );
    return this.one("SELECT * FROM interaction_events WHERE id=?", id)!;
  }

  listInteractions(cameraId?: number, limit = 200): Row[] {
    return cameraId !== undefined
      ? this.rows("SELECT * FROM interaction_events WHERE camera_id=? ORDER BY ts_ms DESC LIMIT ?", cameraId, limit)
      : this.rows("SELECT * FROM interaction_events ORDER BY ts_ms DESC LIMIT ?", limit);
  }

  insertObjectCatalog(row: Row): Row {
    const id = String(row.id ?? newId("as_"));
    this.run(
      `INSERT INTO object_catalog (id, site_id, name, sku, kind, unit, critical, detector_label, metadata_json, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      id,
      row.site_id ?? "main",
      row.name,
      row.sku ?? null,
      row.kind ?? "item",
      row.unit ?? "piece",
      row.critical ? 1 : 0,
      row.detector_label ?? null,
      JSON.stringify(row.metadata ?? null),
      nowIso(),
    );
    return this.one("SELECT * FROM object_catalog WHERE id=?", id)!;
  }

  listObjectCatalog(siteId = "main"): Row[] {
    return this.rows("SELECT * FROM object_catalog WHERE site_id=? ORDER BY name", siteId);
  }

  getObjectCatalog(id: string): Row | undefined {
    return this.one("SELECT * FROM object_catalog WHERE id=?", id);
  }

  findCatalogByLabel(siteId: string, label: string): Row | undefined {
    return this.one(
      "SELECT * FROM object_catalog WHERE site_id=? AND detector_label=? ORDER BY created_at LIMIT 1",
      siteId,
      label,
    );
  }

  insertObjectEvent(row: Row): Row {
    const id = String(row.id ?? newId("oe_"));
    const siteId = String(row.site_id ?? "main");
    const catalogId = row.catalog_id
      ?? (row.label ? this.findCatalogByLabel(siteId, String(row.label))?.id : null)
      ?? null;
    this.run(
      `INSERT INTO object_events (id, site_id, camera_id, zone_id, object_track_id, catalog_id,
         label, type, ts_ms, confidence, status, fid, evidence_key, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      siteId,
      row.camera_id,
      row.zone_id ?? null,
      row.object_track_id ?? null,
      catalogId,
      row.label ?? null,
      row.type,
      row.ts_ms,
      row.confidence ?? null,
      row.status ?? "detected",
      row.fid ?? null,
      row.evidence_key ?? null,
      nowIso(),
    );
    return this.one("SELECT * FROM object_events WHERE id=?", id)!;
  }

  listObjectEvents(options: { cameraId?: number; catalogId?: string; limit?: number } = {}): Row[] {
    const limit = Math.min(1000, Math.max(1, options.limit ?? 200));
    if (options.cameraId !== undefined) {
      return this.rows(
        "SELECT * FROM object_events WHERE camera_id=? ORDER BY ts_ms DESC LIMIT ?",
        options.cameraId,
        limit,
      );
    }
    if (options.catalogId) {
      return this.rows(
        "SELECT * FROM object_events WHERE catalog_id=? ORDER BY ts_ms DESC LIMIT ?",
        options.catalogId,
        limit,
      );
    }
    return this.rows("SELECT * FROM object_events ORDER BY ts_ms DESC LIMIT ?", limit);
  }

  insertObjectAnnotation(row: Row): Row {
    const id = String(row.id ?? newId("oa_"));
    this.run(
      `INSERT INTO object_annotations (id, video_id, frame_ms, class_id, bbox_json, track_id, source, status, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      id,
      row.video_id,
      row.frame_ms,
      row.class_id,
      JSON.stringify(row.bbox),
      row.track_id ?? null,
      row.source ?? "manual",
      row.status ?? "confirmed",
      nowIso(),
    );
    return this.one("SELECT * FROM object_annotations WHERE id=?", id)!;
  }

  listObjectAnnotations(videoId: string): Row[] {
    return this.rows(
      "SELECT * FROM object_annotations WHERE video_id=? ORDER BY frame_ms, created_at",
      videoId,
    );
  }

  insertLiveObject(row: Row): Row {
    const id = String(row.id ?? newId("loa_"));
    this.run(
      `INSERT INTO live_object_annotations
       (id, site_id, camera_id, fid, wall_ms, ts_ms, bbox_json, class_id, catalog_id,
        track_id, note, source, status, version, supersedes_id, frame_key, capture_id,
        width, height, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      row.site_id ?? "main",
      row.camera_id,
      row.fid,
      row.wall_ms,
      row.ts_ms ?? null,
      JSON.stringify(row.bbox),
      row.class_id,
      row.catalog_id ?? null,
      row.track_id ?? null,
      row.note ?? null,
      row.source ?? "human",
      row.status ?? "confirmed",
      Number(row.version ?? 1),
      row.supersedes_id ?? null,
      row.frame_key ?? null,
      row.capture_id ?? null,
      row.width ?? null,
      row.height ?? null,
      row.created_by ?? null,
      nowIso(),
    );
    return this.one("SELECT * FROM live_object_annotations WHERE id=?", id)!;
  }

  listLiveObjects(options: { cameraId?: number; fromMs?: number; toMs?: number; limit?: number } = {}): Row[] {
    const limit = Math.min(1000, Math.max(1, options.limit ?? 500));
    if (options.cameraId !== undefined) {
      return this.rows(
        `SELECT * FROM live_object_annotations WHERE camera_id=? AND wall_ms>=? AND wall_ms<=?
         ORDER BY wall_ms DESC LIMIT ?`,
        options.cameraId,
        options.fromMs ?? 0,
        options.toMs ?? Number.MAX_SAFE_INTEGER,
        limit,
      );
    }
    return this.rows("SELECT * FROM live_object_annotations ORDER BY wall_ms DESC LIMIT ?", limit);
  }

  getLiveObject(id: string): Row | undefined {
    return this.one("SELECT * FROM live_object_annotations WHERE id=?", id);
  }

  updateLiveObject(id: string, fields: Row): Row | undefined {
    const allowed = ["bbox_json", "class_id", "catalog_id", "track_id", "note", "status", "capture_id"];
    const keys = Object.keys(fields).filter((key) => allowed.includes(key));
    if (keys.length === 0) return this.getLiveObject(id);
    this.run(
      `UPDATE live_object_annotations SET ${keys.map((key) => `${key}=?`).join(", ")},
       version=version+1 WHERE id=?`,
      ...keys.map((key) => fields[key]),
      id,
    );
    return this.getLiveObject(id);
  }

  insertLiveAction(row: Row): Row {
    const id = String(row.id ?? newId("laa_"));
    this.run(
      `INSERT INTO live_action_annotations
       (id, site_id, camera_id, start_wall_ms, end_wall_ms, start_fid, end_fid,
        action_class_id, track_id, object_annotation_id, note, source, status,
        version, supersedes_id, capture_id, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      row.site_id ?? "main",
      row.camera_id,
      row.start_wall_ms,
      row.end_wall_ms,
      row.start_fid ?? null,
      row.end_fid ?? null,
      row.action_class_id,
      row.track_id ?? null,
      row.object_annotation_id ?? null,
      row.note ?? null,
      row.source ?? "human",
      row.status ?? "confirmed",
      Number(row.version ?? 1),
      row.supersedes_id ?? null,
      row.capture_id ?? null,
      row.created_by ?? null,
      nowIso(),
    );
    return this.one("SELECT * FROM live_action_annotations WHERE id=?", id)!;
  }

  listLiveActions(options: { cameraId?: number; fromMs?: number; toMs?: number; limit?: number } = {}): Row[] {
    const limit = Math.min(1000, Math.max(1, options.limit ?? 500));
    if (options.cameraId !== undefined) {
      return this.rows(
        `SELECT * FROM live_action_annotations WHERE camera_id=? AND start_wall_ms>=? AND start_wall_ms<=?
         ORDER BY start_wall_ms DESC LIMIT ?`,
        options.cameraId,
        options.fromMs ?? 0,
        options.toMs ?? Number.MAX_SAFE_INTEGER,
        limit,
      );
    }
    return this.rows("SELECT * FROM live_action_annotations ORDER BY start_wall_ms DESC LIMIT ?", limit);
  }

  getLiveAction(id: string): Row | undefined {
    return this.one("SELECT * FROM live_action_annotations WHERE id=?", id);
  }

  updateLiveAction(id: string, fields: Row): Row | undefined {
    const allowed = [
      "action_class_id",
      "track_id",
      "object_annotation_id",
      "note",
      "status",
      "capture_id",
      "materialized_video_id",
      "materialized_capture_id",
      "materialize_status",
    ];
    const keys = Object.keys(fields).filter((key) => allowed.includes(key));
    if (keys.length === 0) return this.getLiveAction(id);
    this.run(
      `UPDATE live_action_annotations SET ${keys.map((key) => `${key}=?`).join(", ")},
       version=version+1 WHERE id=?`,
      ...keys.map((key) => fields[key]),
      id,
    );
    return this.getLiveAction(id);
  }

  insertDatasetLiveItem(row: Row): Row {
    this.run(
      `INSERT INTO dataset_live_items (dataset_id, kind, annotation_id, split, frame_key, created_at)
       VALUES (?,?,?,?,?,?)
       ON CONFLICT(dataset_id, kind, annotation_id) DO UPDATE SET
         split=excluded.split, frame_key=excluded.frame_key`,
      row.dataset_id,
      row.kind,
      row.annotation_id,
      row.split ?? "train",
      row.frame_key ?? null,
      nowIso(),
    );
    return this.one(
      "SELECT * FROM dataset_live_items WHERE dataset_id=? AND kind=? AND annotation_id=?",
      row.dataset_id,
      row.kind,
      row.annotation_id,
    )!;
  }

  listDatasetLiveItems(datasetId: string): Row[] {
    return this.rows(
      "SELECT * FROM dataset_live_items WHERE dataset_id=? ORDER BY created_at DESC",
      datasetId,
    );
  }

  insertActivity(row: Row): Row {
    const id = String(row.id ?? newId("act_"));
    this.run(
      `INSERT INTO activity_windows (id, site_id, camera_id, track_id, type, zone_id,
         started_ms, ended_ms, duration_ms, confidence, status, evidence_key, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      row.site_id ?? "main",
      row.camera_id,
      row.track_id ?? null,
      row.type,
      row.zone_id ?? null,
      row.started_ms,
      row.ended_ms ?? null,
      row.duration_ms ?? null,
      row.confidence ?? null,
      row.status ?? "detected",
      row.evidence_key ?? null,
      nowIso(),
    );
    return this.one("SELECT * FROM activity_windows WHERE id=?", id)!;
  }

  updateActivity(id: string, fields: Row): Row | undefined {
    const keys = Object.keys(fields);
    if (keys.length === 0) return this.one("SELECT * FROM activity_windows WHERE id=?", id);
    this.run(
      `UPDATE activity_windows SET ${keys.map((key) => `${key}=?`).join(", ")} WHERE id=?`,
      ...keys.map((key) => fields[key]),
      id,
    );
    return this.one("SELECT * FROM activity_windows WHERE id=?", id);
  }

  listActivities(options: { cameraId?: number; type?: string; limit?: number } = {}): Row[] {
    const limit = Math.min(1000, Math.max(1, options.limit ?? 200));
    if (options.cameraId !== undefined) {
      return this.rows(
        "SELECT * FROM activity_windows WHERE camera_id=? ORDER BY started_ms DESC LIMIT ?",
        options.cameraId,
        limit,
      );
    }
    if (options.type) {
      return this.rows(
        "SELECT * FROM activity_windows WHERE type=? ORDER BY started_ms DESC LIMIT ?",
        options.type,
        limit,
      );
    }
    return this.rows("SELECT * FROM activity_windows ORDER BY started_ms DESC LIMIT ?", limit);
  }

  insertAudioSession(row: Row): Row {
    const id = String(row.id ?? newId("aud_"));
    this.run(
      `INSERT INTO audio_sessions (id, site_id, source_id, camera_id, zone_id, t0_wall_ms, t1_wall_ms,
         wav_key, duration_ms, bytes, status, consent, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      row.site_id ?? "main",
      row.source_id,
      row.camera_id ?? null,
      row.zone_id ?? null,
      row.t0_wall_ms,
      row.t1_wall_ms ?? null,
      row.wav_key ?? null,
      row.duration_ms ?? null,
      row.bytes ?? null,
      row.status ?? "recording",
      row.consent ?? "policy",
      nowIso(),
    );
    return this.one("SELECT * FROM audio_sessions WHERE id=?", id)!;
  }

  updateAudioSession(id: string, fields: Row): Row | undefined {
    const keys = Object.keys(fields);
    if (keys.length === 0) return this.one("SELECT * FROM audio_sessions WHERE id=?", id);
    this.run(
      `UPDATE audio_sessions SET ${keys.map((key) => `${key}=?`).join(", ")} WHERE id=?`,
      ...keys.map((key) => fields[key]),
      id,
    );
    return this.one("SELECT * FROM audio_sessions WHERE id=?", id);
  }

  getAudioSession(id: string): Row | undefined {
    return this.one("SELECT * FROM audio_sessions WHERE id=?", id);
  }

  listAudioSessions(limit = 100): Row[] {
    return this.rows(
      "SELECT * FROM audio_sessions ORDER BY t0_wall_ms DESC LIMIT ?",
      Math.min(1000, Math.max(1, limit)),
    );
  }

  insertTranscript(row: Row): Row {
    const id = String(row.id ?? newId("tr_"));
    this.run(
      `INSERT INTO transcripts (id, session_id, model, language, text, segments_json, created_at)
       VALUES (?,?,?,?,?,?,?)`,
      id,
      row.session_id,
      row.model ?? null,
      row.language ?? null,
      row.text,
      JSON.stringify(row.segments ?? []),
      nowIso(),
    );
    const segments = Array.isArray(row.segments) ? row.segments : [];
    const stmt = this.conn.prepare(
      `INSERT INTO transcript_segments (id, transcript_id, start_ms, end_ms, text, speaker, confidence)
       VALUES (?,?,?,?,?,?,?)`,
    );
    for (const segment of segments as Row[]) {
      stmt.run(
        newId("seg_"),
        id,
        Number(segment.start_ms ?? 0),
        Number(segment.end_ms ?? 0),
        String(segment.text ?? ""),
        segment.speaker == null ? null : String(segment.speaker),
        segment.confidence == null ? null : Number(segment.confidence),
      );
    }
    return this.one("SELECT * FROM transcripts WHERE id=?", id)!;
  }

  getTranscriptForSession(sessionId: string): Row | undefined {
    return this.one("SELECT * FROM transcripts WHERE session_id=? ORDER BY created_at DESC", sessionId);
  }

  listTranscriptSegments(transcriptId: string): Row[] {
    return this.rows(
      "SELECT * FROM transcript_segments WHERE transcript_id=? ORDER BY start_ms",
      transcriptId,
    );
  }

  insertDialogueAnalysis(row: Row): Row {
    const id = String(row.id ?? newId("dlg_"));
    this.run(
      `INSERT INTO dialogue_analyses (id, session_id, summary, metrics_json, evidence_json, created_at)
       VALUES (?,?,?,?,?,?)`,
      id,
      row.session_id,
      row.summary,
      JSON.stringify(row.metrics ?? null),
      JSON.stringify(row.evidence ?? []),
      nowIso(),
    );
    return this.one("SELECT * FROM dialogue_analyses WHERE id=?", id)!;
  }

  listDialogueAnalyses(sessionId?: string, limit = 100): Row[] {
    return sessionId
      ? this.rows(
          "SELECT * FROM dialogue_analyses WHERE session_id=? ORDER BY created_at DESC LIMIT ?",
          sessionId,
          limit,
        )
      : this.rows("SELECT * FROM dialogue_analyses ORDER BY created_at DESC LIMIT ?", limit);
  }

  insertProject(row: Row): Row {
    const id = String(row.id ?? newId("prj_"));
    const now = nowIso();
    this.run(
      "INSERT INTO projects (id, site_id, name, settings_json, created_at, updated_at) VALUES (?,?,?,?,?,?)",
      id,
      row.site_id ?? "main",
      row.name,
      JSON.stringify(row.settings ?? {}),
      now,
      now,
    );
    return this.one("SELECT * FROM projects WHERE id=?", id)!;
  }

  listProjects(): Row[] {
    return this.rows("SELECT * FROM projects ORDER BY updated_at DESC");
  }

  getProject(id: string): Row | undefined {
    return this.one("SELECT * FROM projects WHERE id=?", id);
  }

  insertTrack(row: Row): Row {
    const id = String(row.id ?? newId("trk_"));
    this.run(
      "INSERT INTO timeline_tracks (id, project_id, kind, name, sort, muted, locked) VALUES (?,?,?,?,?,?,?)",
      id,
      row.project_id,
      row.kind ?? "video",
      row.name ?? "Video",
      row.sort ?? 0,
      row.muted ? 1 : 0,
      row.locked ? 1 : 0,
    );
    return this.one("SELECT * FROM timeline_tracks WHERE id=?", id)!;
  }

  listTimelineTracks(projectId: string): Row[] {
    return this.rows(
      "SELECT * FROM timeline_tracks WHERE project_id=? ORDER BY sort, name",
      projectId,
    );
  }

  insertTimelineItem(row: Row): Row {
    const id = String(row.id ?? newId("ti_"));
    this.run(
      `INSERT INTO timeline_items (id, track_id, source_kind, source_id, in_ms, out_ms, start_ms,
         duration_ms, text, style_json, sort)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      row.track_id,
      row.source_kind,
      row.source_id,
      row.in_ms ?? 0,
      row.out_ms ?? null,
      row.start_ms ?? 0,
      row.duration_ms ?? null,
      row.text ?? null,
      JSON.stringify(row.style ?? null),
      row.sort ?? 0,
    );
    return this.one("SELECT * FROM timeline_items WHERE id=?", id)!;
  }

  listTimelineItems(projectId: string): Row[] {
    return this.rows(
      `SELECT ti.* FROM timeline_items ti
       JOIN timeline_tracks tt ON tt.id=ti.track_id
       WHERE tt.project_id=? ORDER BY tt.sort, ti.sort, ti.start_ms`,
      projectId,
    );
  }

  deleteTimelineItem(projectId: string, itemId: string): boolean {
    const before = this.one(
      `SELECT ti.id FROM timeline_items ti JOIN timeline_tracks tt ON tt.id=ti.track_id
       WHERE ti.id=? AND tt.project_id=?`,
      itemId,
      projectId,
    );
    if (!before) return false;
    this.run("DELETE FROM timeline_items WHERE id=?", itemId);
    return true;
  }

  deleteTimelineTrack(projectId: string, trackId: string): boolean {
    const track = this.one(
      "SELECT id FROM timeline_tracks WHERE id=? AND project_id=?",
      trackId,
      projectId,
    );
    if (!track) return false;
    this.run("DELETE FROM timeline_items WHERE track_id=?", trackId);
    this.run("DELETE FROM timeline_tracks WHERE id=?", trackId);
    return true;
  }

  insertRender(row: Row): Row {
    const id = String(row.id ?? newId("rnd_"));
    this.run(
      `INSERT INTO renders (id, project_id, status, path_key, sha256, duration_ms, manifest_json, error, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      id,
      row.project_id,
      row.status ?? "queued",
      row.path_key ?? null,
      row.sha256 ?? null,
      row.duration_ms ?? null,
      JSON.stringify(row.manifest ?? null),
      row.error ?? null,
      nowIso(),
    );
    return this.one("SELECT * FROM renders WHERE id=?", id)!;
  }

  updateRender(id: string, fields: Row): Row | undefined {
    const keys = Object.keys(fields);
    if (keys.length === 0) return this.one("SELECT * FROM renders WHERE id=?", id);
    this.run(
      `UPDATE renders SET ${keys.map((key) => `${key}=?`).join(", ")} WHERE id=?`,
      ...keys.map((key) => fields[key]),
      id,
    );
    return this.one("SELECT * FROM renders WHERE id=?", id);
  }

  getRender(id: string): Row | undefined {
    return this.one("SELECT * FROM renders WHERE id=?", id);
  }

  listRenders(projectId?: string): Row[] {
    return projectId
      ? this.rows("SELECT * FROM renders WHERE project_id=? ORDER BY created_at DESC", projectId)
      : this.rows("SELECT * FROM renders ORDER BY created_at DESC LIMIT 200");
  }

  insertCameraLog(row: Row): void {
    this.run(
      `INSERT INTO camera_logs (id, at, source_id, level, event, message, meta_json)
       VALUES (?,?,?,?,?,?,?)`,
      newId("cl_"),
      row.at ?? nowIso(),
      row.source_id ?? null,
      row.level ?? "info",
      row.event,
      row.message,
      JSON.stringify(row.meta ?? null),
    );
  }

  listCameraLogs(options: { sourceId?: number; level?: string; limit?: number } = {}): Row[] {
    const limit = Math.min(2000, Math.max(1, options.limit ?? 300));
    if (options.sourceId !== undefined && options.level) {
      return this.rows(
        "SELECT * FROM camera_logs WHERE source_id=? AND level=? ORDER BY at DESC LIMIT ?",
        options.sourceId,
        options.level,
        limit,
      );
    }
    if (options.sourceId !== undefined) {
      return this.rows(
        "SELECT * FROM camera_logs WHERE source_id=? ORDER BY at DESC LIMIT ?",
        options.sourceId,
        limit,
      );
    }
    if (options.level) {
      return this.rows(
        "SELECT * FROM camera_logs WHERE level=? ORDER BY at DESC LIMIT ?",
        options.level,
        limit,
      );
    }
    return this.rows("SELECT * FROM camera_logs ORDER BY at DESC LIMIT ?", limit);
  }

  insertAudit(row: Row): void {
    this.run(
      `INSERT INTO audit_log (id, at, actor, action, entity, entity_id, ip, meta_json)
       VALUES (?,?,?,?,?,?,?,?)`,
      newId("aud_"),
      nowIso(),
      row.actor ?? null,
      row.action,
      row.entity ?? null,
      row.entity_id ?? null,
      row.ip ?? null,
      JSON.stringify(row.meta ?? null),
    );
  }

  listAudit(limit = 200): Row[] {
    return this.rows(
      "SELECT * FROM audit_log ORDER BY at DESC LIMIT ?",
      Math.min(1000, Math.max(1, limit)),
    );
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
         mp4_key, meta_key, bytes, sha256, manifest_json, status, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, row.camera_id, row.kind, row.t0_ms, row.t1_ms ?? null, row.fps ?? null,
      row.width ?? null, row.height ?? null, row.frame_count ?? null, row.mp4_key ?? null,
      row.meta_key ?? null, row.bytes ?? null, row.sha256 ?? null, row.manifest_json ?? null,
      row.status ?? "ready", nowIso(),
    );
    return this.one("SELECT * FROM captures WHERE id=?", id)!;
  }

  getCapture(id: string): Row | undefined {
    return this.one("SELECT * FROM captures WHERE id=?", id);
  }

  deleteCapture(id: string): void {
    this.run("DELETE FROM captures WHERE id=?", id);
  }

  deleteAudioSession(id: string): void {
    this.run(
      `DELETE FROM transcript_segments WHERE transcript_id IN (SELECT id FROM transcripts WHERE session_id=?)`,
      id,
    );
    this.run("DELETE FROM transcripts WHERE session_id=?", id);
    this.run("DELETE FROM dialogue_analyses WHERE session_id=?", id);
    this.run("DELETE FROM speaker_turns WHERE session_id=?", id);
    this.run("DELETE FROM audio_sessions WHERE id=?", id);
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
      `INSERT INTO clips (id, event_id, video_id, path_key, start_ms, end_ms, sha256, manifest_json, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      id,
      row.event_id ?? null,
      row.video_id,
      row.path_key,
      row.start_ms,
      row.end_ms,
      row.sha256 ?? null,
      row.manifest_json ?? null,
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
