/** REST /api/v1 на Hono. Только локальный режим. */
import { execFile } from "node:child_process";
import { loadavg } from "node:os";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { Readable } from "node:stream";
import { promisify } from "node:util";

import { PRODUCT, SETTING_RANGES, validAspect } from "@edgevision/shared";
import { Hono } from "hono";
import {
  AnnotationCreateSchema,
  AnnotationPatchSchema,
  AssetCreateSchema,
  AssetEventCreateSchema,
  AssistantQuerySchema,
  DatasetCreateSchema,
  EventBatchSchema,
  EventStatusSchema,
  ExperimentCreateSchema,
  CaptureCreateSchema,
  MarkerCreateSchema,
  LiveActionCreateSchema,
  LiveActionPatchSchema,
  LiveObjectCreateSchema,
  LiveObjectPatchSchema,
  LiveToDatasetSchema,
  ModelRegisterSchema,
  ObjectAnnotationCreateSchema,
  ProjectCreateSchema,
  ProjectPatchSchema,
  TimelineItemCreateSchema,
  TrackCreateSchema,
  ReconcilePatchSchema,
  SettingsPatchSchema,
  ShiftCreateSchema,
  ShiftPatchSchema,
  SourceCreateSchema,
  SourceUpdateSchema,
  ZoneSchema,
  jsonBody,
} from "./schemas.js";

import type { BlobStore } from "./blob.js";
import type { Config, RuntimeSettings } from "./config.js";
import { newId, nowIso, type Db, type Row } from "./db.js";
import type { AudioBridge } from "./audio.js";
import type { JobRunner } from "./jobs.js";
import { answerQuestion } from "./assistant.js";
import { REPO_ROOT } from "./python.js";
import { clipRange, extractClip } from "./clips.js";
import { encodeJpegFrames } from "./captures.js";
import { parseReceipts } from "./pos_import.js";
import { readCookie, verifyToken } from "./auth.js";
import { classCoverage, splitByVideo } from "./datasets.js";
import { expiredRows } from "./retention.js";
import { mjpegResponse } from "./mjpeg.js";
import type { RingFrame } from "./ringbuffer.js";
import { createCaptureFromFrames } from "./live_capture.js";
import { MirageService } from "./mirage.js";
import { suggestMatch } from "./reconcile.js";
import { summarizeReconciliation } from "./reports.js";
import { buildStory } from "./story.js";
import type { WorkerPool } from "./live.js";
import {
  deleteSource,
  getSource,
  insertSource,
  listSources,
  resolveSourceUrl,
  updateSource,
} from "./sources.js";

const execFileAsync = promisify(execFile);

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ApiContext {
  config: Config;
  db: Db;
  blob: BlobStore;
  live: WorkerPool;
  jobs: JobRunner;
  audio?: AudioBridge | null;
}

const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".avi", ".mkv", ".webm"]);

function safeJson(value: unknown): unknown {
  if (typeof value !== "string") return value ?? null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** API-ключи настроек → ключи диапазонов в shared. */
const LIMIT_KEYS = {
  analysis_fps: "analysis_fps",
  stream_jpeg_quality: "stream_jpeg_quality",
  process_width: "process_width",
  process_height: "process_height",
  stream_max_fps: "stream_max_fps",
  retention_video_days: "retention_video_days",
  retention_clip_days: "retention_clip_days",
  num_poses: "pose_num_poses",
  min_detection: "pose_min_detection",
  min_presence: "pose_min_presence",
  min_tracking: "pose_min_tracking",
  num_hands: "hand_num_hands",
  object_min_score: "object_min_score",
  object_every_n: "object_every_n",
  hand_min_detection: "hand_min_detection",
  hand_min_presence: "hand_min_presence",
  hand_min_tracking: "hand_min_tracking",
} as const satisfies Record<string, keyof typeof SETTING_RANGES>;

function settingsPayload(s: RuntimeSettings): Record<string, unknown> {
  return {
    analysis_fps: s.analysisFps,
    process_width: s.processWidth,
    process_height: s.processHeight,
    stream_jpeg_quality: s.streamJpegQuality,
    stream_max_fps: s.streamMaxFps,
    retention_video_days: s.videoRetentionDays,
    retention_clip_days: s.clipRetentionDays,
    num_poses: s.numPoses,
    min_detection: s.minDetection,
    min_presence: s.minPresence,
    min_tracking: s.minTracking,
    num_hands: s.numHands,
    hands_enabled: s.handsEnabled,
    hand_overlay: s.handOverlay,
    objects_enabled: s.objectsEnabled,
    object_min_score: s.objectMinScore,
    object_every_n: s.objectEveryN,
    hand_min_detection: s.handMinDetection,
    hand_min_presence: s.handMinPresence,
    hand_min_tracking: s.handMinTracking,
    delegate: s.delegate,
    event_dwell_ms: s.eventDwellMs,
    event_debounce_ms: s.eventDebounceMs,
    hysteresis_in: s.hysteresisIn,
    hysteresis_out: s.hysteresisOut,
    event_cooldown_ms: s.eventCooldownMs,
    event_merge_gap_ms: s.eventMergeGapMs,
    pose_overlay: s.poseOverlay,
    show_points: s.showPoints,
    limits: Object.fromEntries(
      Object.entries(LIMIT_KEYS).map(([apiKey, rangeKey]) => [
        apiKey,
        [SETTING_RANGES[rangeKey].min, SETTING_RANGES[rangeKey].max],
      ]),
    ),
  };
}

function fractionToNumber(value: string | undefined): number | null {
  if (!value) return null;
  const [a, b] = value.split("/").map(Number);
  if (!Number.isFinite(a)) return null;
  if (b === undefined || !Number.isFinite(b) || b === 0) return a || null;
  return a / b;
}

async function probeVideo(path: string): Promise<Record<string, number | null>> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", path],
      { maxBuffer: 4 * 1024 * 1024 },
    );
    const data = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: Array<Record<string, unknown>>;
    };
    const video = (data.streams ?? []).find((s) => s.codec_type === "video");
    const fps = fractionToNumber(video?.avg_frame_rate as string | undefined);
    const duration = Number(data.format?.duration ?? 0);
    return {
      duration_ms: duration > 0 ? Math.round(duration * 1000) : null,
      width: (video?.width as number) ?? null,
      height: (video?.height as number) ?? null,
      fps,
    };
  } catch {
    return { duration_ms: null, width: null, height: null, fps: null };
  }
}

function makeThumbnail(input: string, output: string): Promise<void> {
  return execFileAsync("ffmpeg", [
    "-y",
    "-ss",
    "0.5",
    "-i",
    input,
    "-frames:v",
    "1",
    "-vf",
    "scale=320:-2",
    output,
  ]).then(
    () => undefined,
    () => undefined,
  );
}

function videoMime(filename: string): string {
  const ext = extname(filename).toLowerCase();
  if (ext === ".webm") return "video/webm";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".mkv") return "video/x-matroska";
  return "video/mp4";
}

function fileResponse(path: string, contentType: string, filename?: string): Response {
  const size = statSync(path).size;
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Content-Length": String(size),
  };
  if (filename) headers["Content-Disposition"] = `inline; filename="${filename}"`;
  return new Response(Readable.toWeb(createReadStream(path)) as unknown as BodyInit, {
    headers,
  });
}

function rangeResponse(
  path: string,
  contentType: string,
  range: string,
): Response | null {
  const match = /bytes=(\d*)-(\d*)/.exec(range);
  if (!match) return null;
  const size = statSync(path).size;
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Number(match[2]) : size - 1;
  if (start >= size || end < start) return null;
  return new Response(
    Readable.toWeb(createReadStream(path, { start, end })) as unknown as BodyInit,
    {
      status: 206,
      headers: {
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Length": String(end - start + 1),
      },
    },
  );
}


export function createV1(ctx: ApiContext): Hono {
  const { config, db, blob, live, jobs, audio } = ctx;
  const mirage = new MirageService(db, config);
  const v1 = new Hono();

  // ---------- system ----------
  v1.get("/health", (c) =>
    c.json({ status: "ok", version: "0.5.0", product: PRODUCT }),
  );

  v1.get("/system", (c) => {
    const st = live.getStatus();
    return c.json({
      camera_status: st.camera_status,
      model_status: st.model_status,
      running: st.running,
      people: st.people,
      src_fps: st.src_fps,
      proc_fps: st.proc_fps,
      inference_ms: st.inference_ms,
      memory_mb: st.memory_mb,
      load: Number(st.load.toFixed(2)),
      host: config.host,
      port: config.port,
      site_id: config.siteId,
      pose_overlay: st.pose_overlay,
      show_points: st.show_points,
      last_frame_at: st.last_frame_at,
      frame_age_ms: st.frame_age_ms,
      reconnect_count: st.reconnect_count,
      error: st.error,
    });
  });

  v1.get("/vlm-models", async (c) => {
    const item = await mirage.status();
    return c.json({ items: [item], total: 1 });
  });

  v1.post("/maintenance/retention", async (c) => {
    let dryRun = true;
    try {
      const body = (await c.req.json()) as { dry_run?: boolean };
      dryRun = body?.dry_run !== false;
    } catch {
      /* тело не обязательно, по умолчанию dry-run */
    }
    const days = config.settings.videoRetentionDays;
    const clipDays = config.settings.clipRetentionDays;
    const videos = expiredRows(db.listVideos(), days);
    const clips = expiredRows(db.listClips(), clipDays);

    const deleted: { videos: string[]; clips: string[] } = { videos: [], clips: [] };
    const skipped: { id: string; reason: string }[] = [];

    for (const video of videos) {
      const id = String(video.id);
      if (video.status === "analyzing") {
        skipped.push({ id, reason: "идёт анализ" });
        continue;
      }
      if (db.countAnnotations(id) > 0) {
        skipped.push({ id, reason: "есть разметка" });
        continue;
      }
      if (!dryRun) {
        blob.delete(String(video.path_key));
        db.deleteVideo(id);
      }
      deleted.videos.push(id);
    }

    for (const clip of clips) {
      const id = String(clip.id);
      if (!dryRun) {
        blob.delete(String(clip.path_key));
        db.deleteClip(id);
      }
      deleted.clips.push(id);
    }

    const captures = expiredRows(db.listCaptures(), clipDays);
    const deletedCaptures: string[] = [];
    for (const capture of captures) {
      const id = String(capture.id);
      if (Number(capture.pinned) === 1) {
        skipped.push({ id, reason: "закреплён" });
        continue;
      }
      if (!dryRun) {
        if (capture.mp4_key) blob.delete(String(capture.mp4_key));
        if (capture.meta_key) blob.delete(String(capture.meta_key));
        db.deleteCapture(id);
      }
      deletedCaptures.push(id);
    }

    const audioSessions = expiredRows(db.rows<Row>("SELECT * FROM audio_sessions"), clipDays);
    const deletedAudio: string[] = [];
    for (const session of audioSessions) {
      const id = String(session.id);
      if (session.status === "recording") {
        skipped.push({ id, reason: "идёт запись" });
        continue;
      }
      if (!dryRun) {
        if (session.wav_key) blob.delete(String(session.wav_key));
        db.deleteAudioSession(id);
      }
      deletedAudio.push(id);
    }

    const renders = expiredRows(db.listRenders(), clipDays);
    const deletedRenders: string[] = [];
    for (const render of renders) {
      const id = String(render.id);
      if (Number(render.pinned) === 1) {
        skipped.push({ id, reason: "закреплён" });
        continue;
      }
      if (!dryRun) {
        if (render.path_key) blob.delete(String(render.path_key));
        db.run("DELETE FROM renders WHERE id=?", id);
      }
      deletedRenders.push(id);
    }

    return c.json({
      ok: true,
      dry_run: dryRun,
      policy: { video_days: days, clip_days: clipDays },
      candidates: {
        videos: videos.length,
        clips: clips.length,
        captures: captures.length,
        audio: audioSessions.length,
        renders: renders.length,
      },
      deleted: { ...deleted, captures: deletedCaptures, audio: deletedAudio, renders: deletedRenders },
      skipped,
    });
  });

  v1.get("/metrics", (c) => {
    const jobs = db.listJobs();
    const cameras = listSources(db).map((source) => {
      const st = live.getStatusFor(source.id);
      return {
        id: source.id,
        name: source.name,
        running: st.running,
        status: st.camera_status,
        proc_fps: st.proc_fps,
        inference_ms: st.inference_ms,
        frame_age_ms: st.frame_age_ms,
        reconnect_count: st.reconnect_count,
      };
    });
    const videos = db.listVideos();
    return c.json({
      site_id: config.siteId,
      uptime_s: Math.round(process.uptime()),
      load: Number(loadavg()[0]?.toFixed(2) ?? 0),
      memory_mb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      jobs: {
        total: jobs.length,
        queued: jobs.filter((j) => j.status === "queued").length,
        running: jobs.filter((j) => j.status === "running").length,
        error: jobs.filter((j) => j.status === "error").length,
      },
      videos: {
        total: videos.length,
        error: videos.filter((v) => v.status === "error").length,
      },
      events_total: db.one<{ c: number }>("SELECT COUNT(*) AS c FROM events")?.c ?? 0,
      receipts_total: db.one<{ c: number }>("SELECT COUNT(*) AS c FROM receipts")?.c ?? 0,
      alerts_open: db.one<{ c: number }>("SELECT COUNT(*) AS c FROM alerts WHERE status='open'")?.c ?? 0,
      cameras,
    });
  });

  v1.get("/config/public", (c) =>
    c.json({
      product: PRODUCT,
      api_version: "v1",
      mode: "local",
      host: config.host,
      port: config.port,
      site_id: config.siteId,
      cameras: Object.keys(config.cameraUrls).map(Number).sort((a, b) => a - b),
      analysis_fps: config.settings.analysisFps,
      process_size: [config.settings.processWidth, config.settings.processHeight],
      stream_jpeg_quality: config.settings.streamJpegQuality,
      stream_max_fps: config.settings.streamMaxFps,
    }),
  );

  // ---------- sources ----------
  v1.get("/logs/cameras", (c) => {
    const sourceId = c.req.query("source_id");
    const level = c.req.query("level");
    const limit = Math.max(1, Math.min(2000, Number(c.req.query("limit")) || 300));
    const items = db.listCameraLogs({
      sourceId: sourceId ? Number(sourceId) : undefined,
      level: level || undefined,
      limit,
    });
    return c.json({ items, total: items.length });
  });

  v1.get("/sources/:id/logs", (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const level = c.req.query("level");
    const limit = Math.max(1, Math.min(2000, Number(c.req.query("limit")) || 300));
    const items = db.listCameraLogs({ sourceId: id, level: level || undefined, limit });
    return c.json({ items, total: items.length });
  });

  v1.get("/sources", (c) => {
    const items = listSources(db).map((source) => {
      const st = live.getStatusFor(source.id);
      const status = st.running ? st.camera_status : "stopped";
      return {
        id: source.id,
        name: source.name,
        kind: source.kind,
        enabled: Boolean(source.enabled),
        status,
        running: st.running,
        uri_ref: source.url_ref,
        configured: Boolean(resolveSourceUrl(source.url_ref, config)),
        last_frame_at: st.last_frame_at,
        frame_age_ms: st.frame_age_ms,
        reconnect_count: st.reconnect_count,
        error: st.error,
      };
    });
    return c.json(items);
  });

  v1.post("/sources", jsonBody(SourceCreateSchema), (c) => {
    const body = c.req.valid("json");
    if (!resolveSourceUrl(body.url_ref, config)) {
      throw new ApiError(422, `Переменная окружения ${body.url_ref} не задана`);
    }
    if (body.id !== undefined && getSource(db, body.id)) {
      throw new ApiError(409, `Источник ${body.id} уже существует`);
    }
    const source = insertSource(db, body);
    const url = resolveSourceUrl(source.url_ref, config);
    if (url) config.cameraUrls[source.id] = url;
    return c.json(source, 201);
  });

  v1.patch("/sources/:id", jsonBody(SourceUpdateSchema), (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const body = c.req.valid("json");
    const source = updateSource(db, id, body);
    return c.json(source);
  });

  v1.delete("/sources/:id", (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    if (live.getStatusFor(id).running) {
      throw new ApiError(409, "Сначала остановите источник");
    }
    deleteSource(db, id);
    delete config.cameraUrls[id];
    return c.json({ ok: true });
  });

  v1.post("/sources/:id/focus", (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    live.focus(id);
    return c.json({ ok: true, source_id: id, profile: "full" });
  });

  v1.post("/sources/:id/restart", (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    live.restart(id);
    return c.json({ ok: true, source_id: id });
  });

  v1.post("/sources/:id/start", (c) => {
    const id = Number(c.req.param("id"));
    const source = getSource(db, id);
    if (!source) throw new ApiError(404, `Источник ${id} не найден`);
    if (!source.enabled) throw new ApiError(409, "Источник отключён");
    const url = resolveSourceUrl(source.url_ref, config);
    if (!url) throw new ApiError(422, `Переменная окружения ${source.url_ref} не задана`);
    config.cameraUrls[id] = url;
    live.start(id);
    return c.json({ ok: true, source_id: id, status: live.getStatusFor(id).camera_status });
  });

  v1.post("/sources/:id/stop", (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    live.stop(id);
    return c.json({ ok: true, source_id: id, status: "stopped" });
  });

  v1.get("/sources/:id/mirage", (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const limit = Math.min(200, Math.max(1, Number(c.req.query("limit")) || 20));
    const items = mirage.latest(id, limit).map((row) => ({
      id: row.id,
      camera_id: row.camera_id,
      fid: row.fid,
      ts_ms: row.ts_ms,
      inference_ms: row.inference_ms,
      init_ms: row.init_ms,
      sections: row.sections ? String(row.sections).split(",") : [],
      result: safeJson(row.result_json),
      created_at: row.created_at,
    }));
    return c.json({ enabled: mirage.enabled, items, total: items.length });
  });

  v1.post("/sources/:id/mirage", async (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    if (!mirage.enabled) throw new ApiError(503, "Mirage отключён (MIRAGE_ENABLED=0)");
    let body: {
      sections?: unknown;
      fields?: unknown;
      max_objects?: unknown;
      max_text_lines?: unknown;
      language?: unknown;
    } = {};
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      /* тело не обязательно */
    }
    const jpeg = live.getJpeg(id);
    if (!jpeg) throw new ApiError(409, "Кадр ещё не получен — дождитесь потока камеры");
    const asList = (value: unknown): string[] | undefined => {
      if (!Array.isArray(value)) return undefined;
      const list = value.map((v) => String(v).trim()).filter(Boolean);
      return list.length ? list : undefined;
    };
    try {
      const outcome = await mirage.describe(
        id,
        jpeg,
        {
          sections: asList(body.sections),
          fields: asList(body.fields),
          maxObjects: Number(body.max_objects) || undefined,
          maxTextLines: Number(body.max_text_lines) || undefined,
          language: typeof body.language === "string" ? body.language : undefined,
        },
        live.getSeq(id),
      );
      return c.json({ ok: true, ...outcome });
    } catch (err) {
      throw new ApiError(502, `Mirage: ${(err as Error).message}`);
    }
  });

  v1.get("/sources/:id/snapshot", (c) => {
    const id = Number(c.req.param("id"));
    const jpeg = live.getJpeg(id);
    if (!jpeg) throw new ApiError(404, "Кадр ещё не получен");
    return new Response(new Uint8Array(jpeg), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
    });
  });

  v1.get("/sources/:id/interactions", (c) => {    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const meta = live.latestMeta(id) ?? {};
    const items = Array.isArray(meta.interactions) ? meta.interactions : [];
    return c.json({ camera_id: id, items, total: items.length });
  });

  v1.get("/interactions/history", (c) => {
    const raw = c.req.query("camera_id");
    const items = db.listInteractions(raw ? Number(raw) : undefined, Number(c.req.query("limit")) || 200);
    return c.json({ items, total: items.length });
  });

  // ---------- assets / object events ----------
  // ---------- projects / timeline ----------
  v1.get("/projects", (c) => {
    const items = db.listProjects();
    return c.json({ items, total: items.length });
  });

  v1.post("/projects", jsonBody(ProjectCreateSchema), (c) => {
    const body = c.req.valid("json");
    return c.json(db.insertProject({ ...body, site_id: config.siteId }), 201);
  });

  v1.get("/projects/:id", (c) => {
    const project = db.getProject(c.req.param("id"));
    if (!project) throw new ApiError(404, "Проект не найден");
    return c.json({
      ...project,
      tracks: db.listTimelineTracks(String(project.id)),
      items: db.listTimelineItems(String(project.id)),
      renders: db.listRenders(String(project.id)),
    });
  });

  v1.patch("/projects/:id", jsonBody(ProjectPatchSchema), (c) => {
    const project = db.getProject(c.req.param("id"));
    if (!project) throw new ApiError(404, "Проект не найден");
    const body = c.req.valid("json");
    const settings = {
      ...(JSON.parse(String(project.settings_json ?? "{}")) as Record<string, unknown>),
      ...(body.settings ?? {}),
    };
    db.run(
      "UPDATE projects SET name=?, settings_json=?, updated_at=? WHERE id=?",
      body.name ?? project.name,
      JSON.stringify(settings),
      nowIso(),
      project.id,
    );
    return c.json(db.getProject(String(project.id))!);
  });

  v1.post("/projects/:id/tracks", jsonBody(TrackCreateSchema), (c) => {
    const project = db.getProject(c.req.param("id"));
    if (!project) throw new ApiError(404, "Проект не найден");
    return c.json(db.insertTrack({ ...c.req.valid("json"), project_id: project.id }), 201);
  });

  v1.post("/projects/:id/items", jsonBody(TimelineItemCreateSchema), (c) => {
    const project = db.getProject(c.req.param("id"));
    if (!project) throw new ApiError(404, "Проект не найден");
    const body = c.req.valid("json");
    const track = db.one<Row>("SELECT * FROM timeline_tracks WHERE id=? AND project_id=?", body.track_id, project.id);
    if (!track) throw new ApiError(404, "Дорожка не найдена в проекте");
    if (body.source_kind === "video" && !db.getVideo(body.source_id)) throw new ApiError(404, "Видео не найдено");
    if (body.source_kind === "clip" && !db.getClip(body.source_id)) throw new ApiError(404, "Клип не найден");
    if (body.source_kind === "capture" && !db.getCapture(body.source_id)) throw new ApiError(404, "Захват не найден");
    return c.json(db.insertTimelineItem({ ...body, track_id: body.track_id }), 201);
  });

  v1.delete("/projects/:id/items/:itemId", (c) => {
    if (!db.deleteTimelineItem(c.req.param("id"), c.req.param("itemId"))) {
      throw new ApiError(404, "Сегмент не найден");
    }
    return c.json({ ok: true });
  });

  v1.delete("/projects/:id/tracks/:trackId", (c) => {
    if (!db.deleteTimelineTrack(c.req.param("id"), c.req.param("trackId"))) {
      throw new ApiError(404, "Дорожка не найдена");
    }
    return c.json({ ok: true });
  });

  v1.post("/projects/:id/render", (c) => {
    const project = db.getProject(c.req.param("id"));
    if (!project) throw new ApiError(404, "Проект не найден");
    const render = db.insertRender({ project_id: project.id, status: "queued" });
    const job = jobs.enqueue("render_timeline", {
      render_id: render.id,
      project_id: project.id,
    });
    return c.json({ render, job }, 202);
  });

  v1.get("/renders", (c) => {
    const projectId = c.req.query("project_id");
    const items = db.listRenders(projectId || undefined);
    return c.json({ items, total: items.length });
  });

  v1.get("/renders/:id/file", (c) => {
    const row = db.getRender(c.req.param("id"));
    if (!row || !row.path_key) throw new ApiError(404, "Рендер не найден");
    const path = blob.path(String(row.path_key));
    if (!existsSync(path)) throw new ApiError(404, "Файл рендера отсутствует");
    const range = c.req.header("range");
    if (range) {
      const ranged = rangeResponse(path, "video/mp4", range);
      if (ranged) return ranged;
    }
    return fileResponse(path, "video/mp4");
  });

  // ---------- audio / transcripts ----------
  v1.get("/audit", (c) => {
    const items = db.listAudit(Math.max(1, Math.min(1000, Number(c.req.query("limit")) || 200)));
    return c.json({ items, total: items.length });
  });

  v1.get("/audio/status", (c) => c.json(audio?.status() ?? { enabled: false, running: false, active_session_id: null, error: null }));

  v1.get("/audio/sessions", (c) => {
    const limit = Math.max(1, Math.min(1000, Number(c.req.query("limit")) || 100));
    const items = db.listAudioSessions(limit);
    return c.json({ items, total: items.length });
  });

  v1.post("/audio/trigger", async (c) => {
    if (!audio) throw new ApiError(503, "Аудио не сконфигурировано");
    let cameraId = 1;
    let zoneId: string | null = null;
    try {
      const body = (await c.req.json()) as { camera_id?: number; zone_id?: string };
      cameraId = Number(body?.camera_id ?? 1);
      zoneId = body?.zone_id ?? null;
    } catch {
      /* тело не обязательно */
    }
    const sessionId = audio.trigger(cameraId, zoneId);
    if (!sessionId) throw new ApiError(422, "Аудио выключено или микрофон недоступен");
    return c.json({ ok: true, session_id: sessionId });
  });

  v1.post("/audio/sessions/:id/transcribe", (c) => {
    const session = db.getAudioSession(c.req.param("id"));
    if (!session) throw new ApiError(404, "Аудиосессия не найдена");
    if (!session.wav_key) throw new ApiError(422, "WAV ещё не готов");
    return c.json(jobs.enqueue("transcribe_audio", { session_id: session.id }));
  });

  v1.get("/transcripts", (c) => {
    const sessionId = c.req.query("session_id");
    if (!sessionId) return c.json({ items: db.listDialogueAnalyses(undefined, 100) });
    const transcript = db.getTranscriptForSession(sessionId);
    if (!transcript) return c.json({ transcript: null, segments: [], dialogue: null });
    const segments = db.listTranscriptSegments(String(transcript.id));
    const dialogue = db.listDialogueAnalyses(sessionId, 1)[0] ?? null;
    return c.json({ transcript, segments, dialogue });
  });

  v1.get("/dialogues", (c) => {
    const sessionId = c.req.query("session_id");
    return c.json({ items: db.listDialogueAnalyses(sessionId || undefined, 100) });
  });

  v1.get("/activities", (c) => {
    const cameraId = c.req.query("camera_id");
    const type = c.req.query("type");
    const limit = Math.max(1, Math.min(1000, Number(c.req.query("limit")) || 200));
    return c.json({
      items: db.listActivities({
        cameraId: cameraId ? Number(cameraId) : undefined,
        type: type || undefined,
        limit,
      }),
    });
  });

  v1.get("/assets", (c) => {
    const site = c.req.query("site_id") ?? config.siteId;
    const items = db.listObjectCatalog(site);
    return c.json({ items, total: items.length });
  });

  v1.post("/assets", jsonBody(AssetCreateSchema), (c) => {
    const body = c.req.valid("json");
    return c.json(
      db.insertObjectCatalog({
        ...body,
        site_id: config.siteId,
      }),
      201,
    );
  });

  v1.get("/assets/events", (c) => {
    const cameraId = c.req.query("camera_id");
    const catalogId = c.req.query("catalog_id");
    const limit = Math.max(1, Math.min(1000, Number(c.req.query("limit")) || 200));
    return c.json({ items: db.listObjectEvents({ cameraId: cameraId ? Number(cameraId) : undefined, catalogId, limit }) });
  });

  v1.post("/assets/events", jsonBody(AssetEventCreateSchema), (c) => {
    const body = c.req.valid("json");
    if (body.catalog_id && !db.getObjectCatalog(body.catalog_id)) {
      throw new ApiError(404, "Объект каталога не найден");
    }
    return c.json(db.insertObjectEvent({ ...body, site_id: config.siteId }), 201);
  });

  v1.get("/assets/:id/history", (c) => {
    const asset = db.getObjectCatalog(c.req.param("id"));
    if (!asset) throw new ApiError(404, "Объект каталога не найден");
    const items = db.listObjectEvents({ catalogId: String(asset.id), limit: 500 });
    return c.json({ asset, items });
  });

  v1.get("/videos/:id/object-annotations", (c) => {
    if (!db.getVideo(c.req.param("id"))) throw new ApiError(404, "Видео не найдено");
    const items = db.listObjectAnnotations(c.req.param("id"));
    return c.json({ items, total: items.length });
  });

  v1.post("/videos/:id/object-annotations", jsonBody(ObjectAnnotationCreateSchema), (c) => {
    if (!db.getVideo(c.req.param("id"))) throw new ApiError(404, "Видео не найдено");
    return c.json(
      db.insertObjectAnnotation({ ...c.req.valid("json"), video_id: c.req.param("id") }),
      201,
    );
  });

  v1.get("/sources/:id/story", (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const minutes = Math.min(120, Math.max(1, Number(c.req.query("minutes")) || 10));
    const from = Date.now() - minutes * 60_000;
    const events = db.rows<{
      id: string; type: string; ts_utc: string | null; duration_ms: number | null; payload_json: string | null;
    }>("SELECT id, type, ts_utc, duration_ms, payload_json FROM events WHERE camera_id=? AND ts_utc>=? ORDER BY ts_utc ASC LIMIT 500",
      id, new Date(from).toISOString());
    const st = live.getStatusFor(id);
    const interactionEvents = db
      .listInteractions(id, 100)
      .filter((row) => Number(row.ts_ms) >= from)
      .reverse()
      .map((row) => ({
        type: String(row.type),
        label: String(row.label),
        status: String(row.status),
        confidence: row.confidence as number | null,
        ts_ms: Number(row.ts_ms),
      }));
    const meta = live.latestMeta(id) ?? {};
    const hands = Array.isArray(meta.hands) ? meta.hands.length : 0;
    const tracks = Array.isArray(meta.tracks) ? meta.tracks.length : 0;
    const interactions = Array.isArray(meta.interactions)
      ? (meta.interactions as { label?: string }[]).map((item) => String(item.label ?? "object"))
      : [];
    const objects = Array.isArray(meta.objects)
      ? (meta.objects as { label?: string }[]).map((item) => String(item.label ?? "object"))
      : [];
    return c.json({
      camera_id: id,
      minutes,
      people: st.people,
      hands,
      tracks,
      objects,
      interactions,
      ...buildStory(events, { people: st.people, hands, tracks, objects, interactions, interactionEvents }),
    });
  });

  v1.get("/sources/:id/live", (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    return c.json({
      camera_id: id,
      running: live.getStatusFor(id).running,
      buffer: live.bridge(id).ring.stats(),
      latest_fid: live.getStatusFor(id).running ? live.getSeq(id) : null,
    });
  });

  v1.get("/sources/:id/buffer/meta/:fid", (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const fid = Number(c.req.param("fid"));
    const frame = live.bridge(id).ring.get(fid);
    if (!frame) throw new ApiError(404, "Кадр уже вытеснен из буфера");
    return c.json({
      fid: frame.fid,
      wall_ms: frame.wall_ms,
      ts_ms: frame.ts_ms,
      meta: frame.meta,
    });
  });

  v1.get("/sources/:id/buffer/frame/:fid", (c) => {
    const id = Number(c.req.param("id"));
    const frame = live.bridge(id).ringFrame(Number(c.req.param("fid")));
    if (!frame) throw new ApiError(404, "Кадр уже вытеснен из буфера");
    return new Response(new Uint8Array(frame.jpeg), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
    });
  });

  v1.get("/sources/:id/buffer/meta", (c) => {
    const id = Number(c.req.param("id"));
    const frames = live.bridge(id).ring.range(0, Number.MAX_SAFE_INTEGER);
    return c.json({
      items: frames.map((frame) => ({ fid: frame.fid, wall_ms: frame.wall_ms, ts_ms: frame.ts_ms, meta: frame.meta })),
      total: frames.length,
    });
  });

  v1.get("/pose-models", (c) => {
    const dir = resolve(REPO_ROOT, "models");
    const items = readdirSync(dir)
      .filter((file) => file.endsWith(".task") || file.endsWith(".tflite"))
      .map((file) => ({
        id: file.replace(/\.(task|tflite)$/, ""),
        file,
        kind: file.endsWith(".tflite") ? "object" : "pose",
        path: `models/${file}`,
        bytes: statSync(resolve(dir, file)).size,
      }));
    return c.json({ items, total: items.length });
  });

  v1.post("/sources/:id/pose-model", async (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const body = (await c.req.json()) as { file?: string };
    const file = String(body?.file ?? "");
    if (!/^[\w.-]+\.task$/.test(file)) throw new ApiError(400, "Ожидается имя .task-файла");
    const path = resolve(REPO_ROOT, "models", file);
    if (!existsSync(path)) throw new ApiError(404, "Модель не найдена в models/");
    if (!live.getStatusFor(id).running) throw new ApiError(409, "Камера не запущена");
    live.setModelPath(id, path);
    return c.json({ ok: true, source_id: id, file });
  });

  v1.post("/sources/:id/buffer/pin", async (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    let body: { from_ms?: number; ttl_ms?: number } = {};
    try {
      body = (await c.req.json()) as { from_ms?: number; ttl_ms?: number };
    } catch {
      /* тело не обязательно */
    }
    const status = live.getStatusFor(id);
    const latest = live.bridge(id).ring.latest();
    const from = body.from_ms ?? latest?.wall_ms ?? Date.now();
    const ttl = Math.min(10 * 60 * 1000, Math.max(1000, body.ttl_ms ?? 10 * 60 * 1000));
    live.bridge(id).ring.pin(from, ttl);
    return c.json({ ok: true, pinned_from: from, ttl_ms: ttl, buffer: live.bridge(id).ring.stats(), running: status.running });
  });

  // ---------- interactive live annotations ----------
  v1.post("/sources/:id/live-annotations/objects", jsonBody(LiveObjectCreateSchema), (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const body = c.req.valid("json");
    const frame = live.bridge(id).ring.get(body.fid);
    if (!frame) throw new ApiError(410, "Кадр уже вытеснен из буфера");
    const annotationId = newId("loa_");
    const frameKey = `live/frames/${annotationId}.jpg`;
    blob.putBytes(frameKey, frame.jpeg);
    const frameMeta = (frame.meta ?? {}) as { w?: number; h?: number };
    const actor = (verifyToken(readCookie(c.req.header("cookie"))) ?? "anonymous");
    const created = db.insertLiveObject({
      id: annotationId,
      camera_id: id,
      fid: body.fid,
      wall_ms: body.wall_ms ?? frame.wall_ms,
      ts_ms: body.ts_ms ?? frame.ts_ms,
      bbox: body.bbox,
      class_id: body.class_id,
      catalog_id: body.catalog_id ?? null,
      track_id: body.track_id ?? null,
      note: body.note ?? null,
      source: body.source ?? "human",
      status: body.status ?? "confirmed",
      frame_key: frameKey,
      width: frameMeta.w ?? config.settings.processWidth,
      height: frameMeta.h ?? config.settings.processHeight,
      created_by: actor,
    });
    db.insertAudit({ actor, action: "live_object", entity: "camera", entity_id: String(id), meta: { annotation_id: created.id } });
    return c.json({ ...created, bbox: JSON.parse(String(created.bbox_json)) }, 201);
  });

  v1.get("/sources/:id/live-annotations", (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const kind = c.req.query("kind") ?? "all";
    const fromMs = c.req.query("from_ms") ? Number(c.req.query("from_ms")) : undefined;
    const toMs = c.req.query("to_ms") ? Number(c.req.query("to_ms")) : undefined;
    const objects = kind === "action"
      ? []
      : db.listLiveObjects({ cameraId: id, fromMs, toMs });
    const actions = kind === "object"
      ? []
      : db.listLiveActions({ cameraId: id, fromMs, toMs });
    return c.json({
      objects: objects.map((row) => ({ ...row, bbox: JSON.parse(String(row.bbox_json)) })),
      actions,
    });
  });

  v1.post("/sources/:id/live-annotations/actions", jsonBody(LiveActionCreateSchema), (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const body = c.req.valid("json");
    const actor = (verifyToken(readCookie(c.req.header("cookie"))) ?? "anonymous");
    const created = db.insertLiveAction({
      created_by: actor,
      camera_id: id,
      start_wall_ms: body.start_wall_ms,
      end_wall_ms: body.end_wall_ms,
      start_fid: body.start_fid ?? null,
      end_fid: body.end_fid ?? null,
      action_class_id: body.action_class_id,
      track_id: body.track_id ?? null,
      object_annotation_id: body.object_annotation_id ?? null,
      note: body.note ?? null,
      capture_id: body.capture_id ?? null,
      status: body.status ?? "confirmed",
    });
    db.insertAudit({ actor, action: "live_action", entity: "camera", entity_id: String(id), meta: { annotation_id: created.id } });
    return c.json(created, 201);
  });

  v1.patch("/live-annotations/objects/:id", jsonBody(LiveObjectPatchSchema), (c) => {
    const body = c.req.valid("json");
    const fields: Row = { ...body };
    if (body.bbox) fields.bbox_json = JSON.stringify(body.bbox);
    delete fields.bbox;
    const row = db.updateLiveObject(c.req.param("id"), fields);
    if (!row) throw new ApiError(404, "Live-аннотация не найдена");
    return c.json(row);
  });

  v1.patch("/live-annotations/actions/:id", jsonBody(LiveActionPatchSchema), (c) => {
    const row = db.updateLiveAction(c.req.param("id"), { ...c.req.valid("json") });
    if (!row) throw new ApiError(404, "Live-действие не найдено");
    return c.json(row);
  });

  v1.post("/live-annotations/:kind/:id/to-dataset", jsonBody(LiveToDatasetSchema), async (c) => {
    const kind = c.req.param("kind");
    if (kind !== "object" && kind !== "action") throw new ApiError(400, "kind: object|action");
    const body = c.req.valid("json");
    const dataset = db.getDataset(body.dataset_id);
    if (!dataset) throw new ApiError(404, "Датасет не найден");
    if (kind === "object") {
      const row = db.getLiveObject(c.req.param("id"));
      if (!row) throw new ApiError(404, "Live-аннотация не найдена");
      const item = db.insertDatasetLiveItem({
        dataset_id: body.dataset_id,
        kind,
        annotation_id: row.id,
        split: body.split ?? "train",
        frame_key: row.frame_key ?? null,
      });
      db.insertAudit({ actor: (verifyToken(readCookie(c.req.header("cookie"))) ?? "anonymous"), action: "live_to_dataset", entity: "dataset", entity_id: body.dataset_id, meta: { kind: "object", annotation_id: row.id } });
      return c.json({ ok: true, item }, 201);
    }

    const action = db.getLiveAction(c.req.param("id"));
    if (!action) throw new ApiError(404, "Live-действие не найдено");
    if (action.start_fid == null || action.end_fid == null) {
      throw new ApiError(422, "Для action-dataset нужны start_fid/end_fid");
    }
    let capture = action.materialized_capture_id
      ? db.getCapture(String(action.materialized_capture_id))
      : undefined;
    if (!capture) {
      const ring = live.bridge(Number(action.camera_id)).ring;
      const frames: RingFrame[] = [];
      for (let fid = Number(action.start_fid); fid <= Number(action.end_fid); fid += 1) {
        const frame = ring.get(fid);
        if (frame) frames.push(frame);
      }
      if (frames.length < 2) throw new ApiError(410, "Кадры действия уже вытеснены; сохраните клип раньше");
      ring.pin(frames[0].wall_ms, 10 * 60 * 1000);
      capture = await createCaptureFromFrames(
        db,
        blob,
        Number(action.camera_id),
        frames,
        { action_id: action.id },
        [String(action.id)],
      );
      db.updateLiveAction(String(action.id), {
        materialized_capture_id: String(capture.id),
        capture_id: String(capture.id),
        materialize_status: "running",
      });
    }
    const job = jobs.enqueue("materialize_live_action", {
      action_id: action.id,
      dataset_id: body.dataset_id,
      split: body.split ?? "train",
      capture_id: capture.id,
    });
    db.insertAudit({
      actor: verifyToken(readCookie(c.req.header("cookie"))) ?? "anonymous",
      action: "live_to_dataset",
      entity: "dataset",
      entity_id: body.dataset_id,
      meta: { kind: "action", annotation_id: action.id, capture_id: capture.id },
    });
    return c.json({ ok: true, job, action_id: action.id, capture_id: capture.id }, 202);
  });

  v1.get("/datasets/:id/live-export", (c) => {
    const dataset = db.getDataset(c.req.param("id"));
    if (!dataset) throw new ApiError(404, "Датасет не найден");
    const items = db.listDatasetLiveItems(String(dataset.id));
    const images: Row[] = [];
    const annotations: Row[] = [];
    const actions: Row[] = [];
    for (const item of items) {
      if (item.kind === "object") {
        const row = db.getLiveObject(String(item.annotation_id));
        if (!row) continue;
        images.push({
          id: row.id,
          camera_id: row.camera_id,
          fid: row.fid,
          wall_ms: row.wall_ms,
          frame_key: row.frame_key,
          width: row.width ?? config.settings.processWidth,
          height: row.height ?? config.settings.processHeight,
        });
        annotations.push({
          id: row.id,
          image_id: row.id,
          category_id: row.class_id,
          bbox: JSON.parse(String(row.bbox_json)),
          status: row.status,
        });
      } else {
        const row = db.getLiveAction(String(item.annotation_id));
        if (!row) continue;
        actions.push(row);
      }
    }
    return c.json({
      dataset: { id: dataset.id, name: dataset.name, task: dataset.task },
      images,
      annotations,
      actions,
      stats: { images: images.length, annotations: annotations.length, actions: actions.length },
    });
  });

  v1.get("/datasets/:id/live-items", (c) => {
    if (!db.getDataset(c.req.param("id"))) throw new ApiError(404, "Датасет не найден");
    const items = db.listDatasetLiveItems(c.req.param("id"));
    return c.json({ items, total: items.length });
  });

  v1.post("/sources/:id/markers", jsonBody(MarkerCreateSchema), (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const body = c.req.valid("json");
    return c.json(
      db.insertMarker({
        camera_id: id,
        ts_ms: body.ts_ms ?? Date.now(),
        end_ts_ms: body.end_ts_ms ?? null,
        fid: body.fid ?? null,
        kind: body.kind,
        class_id: body.class_id ?? null,
        track_id: body.track_id ?? null,
        note: body.note ?? null,
        source: "human",
      }),
      201,
    );
  });

  v1.get("/markers", (c) => {
    const raw = c.req.query("camera_id");
    const items = db.listMarkers(raw ? Number(raw) : undefined);
    return c.json({ items, total: items.length });
  });

  v1.post("/sources/:id/captures", jsonBody(CaptureCreateSchema), async (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const body = c.req.valid("json");
    const ring = live.bridge(id).ring;
    const frames: RingFrame[] = [];
    if (body.from_fid !== undefined && body.to_fid !== undefined) {
      if (body.to_fid - body.from_fid > 5000) throw new ApiError(422, "Слишком длинный диапазон fid");
      for (let fid = body.from_fid; fid <= body.to_fid; fid += 1) {
        const frame = ring.get(fid);
        if (frame) frames.push(frame);
      }
      if (frames.length > 0) ring.pin(frames[0].wall_ms, 10 * 60 * 1000);
    } else {
      const to = body.to_ms ?? Date.now();
      const from = body.from_ms ?? to - (body.seconds ?? 20) * 1000;
      ring.pin(from, 10 * 60 * 1000);
      frames.push(...ring.range(from, to));
    }
    if (frames.length < 2) throw new ApiError(422, "В буфере слишком мало кадров — подождите поток");
    const captureId = newId("cap_");
    const key = `live/captures/${captureId}.mp4`;
    const metaKey = `live/captures/${captureId}.meta.json`;
    const target = blob.path(key);
    mkdirSync(dirname(target), { recursive: true });
    const durationMs = Math.max(1, frames[frames.length - 1].wall_ms - frames[0].wall_ms);
    const fps = Math.max(1, Math.min(30, Math.round(frames.length / (durationMs / 1000))));
    await encodeJpegFrames(
      frames.map((frame) => frame.jpeg),
      target,
      fps,
    );
    const sha256 = createHash("sha256").update(readFileSync(target)).digest("hex");
    const manifest = {
      capture_id: captureId,
      camera_id: id,
      fps,
      sha256,
      frames: frames.length,
      t0_ms: frames[0].wall_ms,
      t1_ms: frames[frames.length - 1].wall_ms,
      requested: body,
    };
    blob.putBytes(
      metaKey,
      Buffer.from(
        JSON.stringify({
          capture_id: captureId,
          camera_id: id,
          fps,
          frames: frames.map((frame) => ({ fid: frame.fid, ts_ms: frame.ts_ms, wall_ms: frame.wall_ms, meta: frame.meta })),
        }),
      ),
    );
    const capture = db.insertCapture({
      id: captureId,
      camera_id: id,
      kind: "range",
      t0_ms: frames[0].wall_ms,
      t1_ms: frames[frames.length - 1].wall_ms,
      fps,
      frame_count: frames.length,
      mp4_key: key,
      meta_key: metaKey,
      bytes: statSync(target).size,
      sha256,
      manifest_json: JSON.stringify(manifest),
      status: "ready",
    });
    for (const annotationId of body.annotation_ids ?? []) {
      db.run("UPDATE live_object_annotations SET capture_id=? WHERE id=?", captureId, annotationId);
      db.run("UPDATE live_action_annotations SET capture_id=? WHERE id=?", captureId, annotationId);
    }
    return c.json(capture, 201);
  });

  v1.get("/captures", (c) => {
    const raw = c.req.query("camera_id");
    const items = db.listCaptures(raw ? Number(raw) : undefined);
    return c.json({ items, total: items.length });
  });

  v1.get("/captures/:id/file", (c) => {
    const capture = db.getCapture(c.req.param("id"));
    if (!capture || !capture.mp4_key) throw new ApiError(404, "Захват не найден");
    const path = blob.path(String(capture.mp4_key));
    if (!existsSync(path)) throw new ApiError(404, "Файл захвата отсутствует");
    const range = c.req.header("range");
    if (range) {
      const ranged = rangeResponse(path, "video/mp4", range);
      if (ranged) return ranged;
    }
    return fileResponse(path, "video/mp4", `capture-${capture.id}.mp4`);
  });

  v1.get("/captures/:id/meta", (c) => {
    const capture = db.getCapture(c.req.param("id"));
    if (!capture || !capture.meta_key) throw new ApiError(404, "Захват не найден");
    return new Response(new Uint8Array(blob.readBytes(String(capture.meta_key))), {
      headers: { "Content-Type": "application/json" },
    });
  });

  v1.get("/sources/:id/tracks", (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    const liveTracks = live.getTracks(id);
    return c.json({ items: liveTracks.items, ts: liveTracks.ts, history: db.listTracks(id) });
  });

  v1.get("/tracks", (c) => {
    const raw = c.req.query("camera_id");
    const items = db.listTracks(raw ? Number(raw) : undefined);
    return c.json({ items, total: items.length });
  });

  v1.get("/sources/:id/stream", (c) => {
    const id = Number(c.req.param("id"));
    if (!getSource(db, id)) throw new ApiError(404, `Источник ${id} не найден`);
    return mjpegResponse(
      () => ({ jpeg: live.getJpeg(id), seq: live.getSeq(id) }),
      config.settings.streamMaxFps,
      c.req.raw.signal,
    );
  });

  // ---------- videos ----------
  v1.get("/videos", (c) => {
    const site = c.req.query("site_id");
    const items = site
      ? db.rows<Row>("SELECT * FROM videos WHERE site_id=? ORDER BY imported_at DESC", site)
      : db.listVideos();
    return c.json({ items, total: items.length });
  });

  v1.post("/videos", async (c) => {
    const body = await c.req.parseBody();
    const file = body.file;
    if (!(file instanceof File) || !file.name) throw new ApiError(400, "Нет имени файла");
    const ext = extname(file.name).toLowerCase() || ".mp4";
    if (!VIDEO_EXTENSIONS.has(ext)) {
      throw new ApiError(400, `Формат ${ext} не поддерживается`);
    }
    const id = newId("vid_");
    const buf = Buffer.from(await file.arrayBuffer());
    const key = `videos/${id}${ext}`;
    blob.putBytes(key, buf);
    const sha = createHash("sha256").update(buf).digest("hex");
    const camera = c.req.query("camera_id");
    const synthetic = c.req.query("demo") === "1";
    const meta = await probeVideo(blob.path(key));
    if (synthetic) db.run("UPDATE videos SET synthetic=1 WHERE id=?", id);
    await makeThumbnail(blob.path(key), blob.path(`thumbnails/${id}.jpg`));
    return c.json(
      db.insertVideo({
        id,
        camera_id: camera ? Number(camera) : null,
        filename: file.name,
        path_key: key,
        sha256: sha,
        duration_ms: meta.duration_ms,
        width: meta.width,
        height: meta.height,
        fps: meta.fps,
        size_bytes: buf.length,
        status: "imported",
      }),
    );
  });

  v1.get("/videos/:id", (c) => {
    const row = db.getVideo(c.req.param("id"));
    if (!row) throw new ApiError(404, "Видео не найдено");
    return c.json(row);
  });

  v1.get("/videos/:id/file", (c) => {
    const row = db.getVideo(c.req.param("id"));
    if (!row) throw new ApiError(404, "Видео не найдено");
    const path = blob.path(row.path_key as string);
    if (!existsSync(path)) throw new ApiError(404, "Файл отсутствует на диске");
    const mime = videoMime(row.filename as string);
    const range = c.req.header("range");
    if (range) {
      const ranged = rangeResponse(path, mime, range);
      if (ranged) return ranged;
    }
    return fileResponse(path, mime, row.filename as string);
  });

  v1.get("/videos/:id/thumbnail", (c) => {
    const path = blob.path(`thumbnails/${c.req.param("id")}.jpg`);
    if (!existsSync(path)) throw new ApiError(404, "Нет миниатюры");
    return fileResponse(path, "image/jpeg");
  });

  v1.post("/videos/:id/analyze", (c) => {
    const id = c.req.param("id");
    if (!db.getVideo(id)) throw new ApiError(404, "Видео не найдено");
    const job = jobs.enqueue("analyze_video", { video_id: id });
    db.updateVideo(id, { status: "analyzing" });
    return c.json({ job, video_id: id });
  });

  v1.get("/videos/:id/poses", (c) => {
    const id = c.req.param("id");
    const from = Number(c.req.query("from_ms") ?? 0);
    const to = Number(c.req.query("to_ms") ?? 1e12);
    const path = blob.path(`poses/${id}.jsonl`);
    if (!existsSync(path)) {
      return c.json({ items: [], total: 0, message: "Позы ещё не рассчитаны — запустите анализ" });
    }
    const items: Row[] = [];
    for (const line of readFileSync(path, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const rec = JSON.parse(line) as Row;
        const t = Number(rec.t_ms ?? 0);
        if (t >= from && t <= to) items.push(rec);
      } catch {
        /* пропускаем битую строку */
      }
    }
    return c.json({ items, total: items.length });
  });

  v1.delete("/videos/:id", (c) => {
    const id = c.req.param("id");
    const row = db.getVideo(id);
    if (!row) throw new ApiError(404, "Видео не найдено");
    try {
      db.deleteVideo(id);
    } catch (err) {
      throw new ApiError(409, err instanceof Error ? err.message : String(err));
    }
    blob.delete(row.path_key as string);
    blob.delete(`poses/${id}.jsonl`);
    blob.delete(`thumbnails/${id}.jpg`);
    return c.json({ ok: true });
  });

  // ---------- annotations ----------
  v1.get("/videos/:id/annotations", (c) => {
    const items = db.listAnnotations(c.req.param("id"));
    return c.json({ items, total: items.length });
  });

  v1.post("/videos/:id/annotations", jsonBody(AnnotationCreateSchema), (c) => {
    const videoId = c.req.param("id");
    const body = c.req.valid("json");
    if (body.video_id !== videoId) throw new ApiError(400, "video_id в пути и теле не совпадают");
    if (!db.getVideo(videoId)) throw new ApiError(404, "Видео не найдено");
    return c.json(db.insertAnnotation({ ...body, video_id: videoId }));
  });

  v1.patch("/annotations/:id", jsonBody(AnnotationPatchSchema), (c) => {
    const id = c.req.param("id");
    const body = c.req.valid("json");
    const fields: Row = Object.fromEntries(
      Object.entries(body).filter(([, v]) => v !== null && v !== undefined),
    );
    if ("start_ms" in fields || "end_ms" in fields) {
      const cur = db.getAnnotation(id);
      if (!cur) throw new ApiError(404, "Аннотация не найдена");
      const start = Number(fields.start_ms ?? cur.start_ms);
      const end = Number(fields.end_ms ?? cur.end_ms);
      if (end <= start) throw new ApiError(400, "end_ms должен быть больше start_ms");
    }
    const row = db.updateAnnotation(id, fields);
    if (!row) throw new ApiError(404, "Аннотация не найдена");
    return c.json(row);
  });

  v1.delete("/annotations/:id", (c) => {
    const id = c.req.param("id");
    if (db.countDatasetItemsForAnnotation(id) > 0) {
      throw new ApiError(409, "Аннотация входит в датасет: сначала исключите её или создайте снимок");
    }
    if (!db.deleteAnnotation(id)) {
      throw new ApiError(404, "Аннотация не найдена");
    }
    return c.json({ ok: true });
  });

  v1.get("/annotations/:id/history", (c) => {
    const items = db.rows(
      "SELECT * FROM annotation_history WHERE annotation_id=? ORDER BY at",
      c.req.param("id"),
    );
    return c.json({ items, total: items.length });
  });

  // ---------- classes ----------
  v1.get("/classes", (c) => {
    const items = db.listClasses().map((r) => ({
      id: r.id,
      key: r.key,
      name_ru: r.name_ru,
      color: r.color,
      parent_id: r.parent_id ?? null,
      sort: r.sort,
      archived: Boolean(r.archived),
    }));
    return c.json(items);
  });

  // ---------- models ----------
  v1.get("/models", (c) => {
    const items = db.listModels();
    return c.json({ items, total: items.length });
  });

  v1.get("/models/:id", (c) => {
    const row = db.getModel(c.req.param("id"));
    if (!row) throw new ApiError(404, "Модель не найдена");
    return c.json(row);
  });

  v1.post("/models/register", jsonBody(ModelRegisterSchema), (c) => {
    return c.json(db.upsertModel(c.req.valid("json")));
  });

  // ---------- datasets ----------
  v1.get("/datasets", (c) => {
    const items = db.listDatasets();
    return c.json({ items, total: items.length });
  });

  v1.post("/datasets", jsonBody(DatasetCreateSchema), (c) => {
    const body = c.req.valid("json");
    const ds = db.insertDataset({
      name: body.name,
      task: body.task ?? "action_recognition",
    });
    const requested = (body.annotation_ids as string[] | undefined) ?? [];
    const annotations = db
      .listAnnotations()
      .filter((a) => requested.length === 0 || requested.includes(a.id as string));
    const split = splitByVideo(
      annotations.map((a) => ({ id: a.id as string, video_id: String(a.video_id) })),
      Number(body.val_ratio ?? 0.2),
    );
    for (const assignment of split.assignments) {
      if (!db.getAnnotation(assignment.id)) continue;
      db.addDatasetItem(ds.id as string, assignment.id, assignment.split);
    }
    const stats = { ...split.stats, warnings: split.warnings };
    db.run(
      "UPDATE datasets SET stats_json=?, split_policy_json=? WHERE id=?",
      JSON.stringify(stats),
      JSON.stringify({ policy: "by_video", val_ratio: Number(body.val_ratio ?? 0.2) }),
      ds.id,
    );
    return c.json(db.getDataset(ds.id as string));
  });

  v1.get("/datasets/:id", (c) => {
    const ds = db.getDataset(c.req.param("id"));
    if (!ds) throw new ApiError(404, "Датасет не найден");
    return c.json({ ...ds, items: db.listDatasetItems(ds.id as string) });
  });

  v1.get("/datasets/:id/coverage", (c) => {
    const ds = db.getDataset(c.req.param("id"));
    if (!ds) throw new ApiError(404, "Датасет не найден");
    const items = db.listDatasetItems(ds.id as string);
    const annotations = items
      .map((item) => db.getAnnotation(String(item.annotation_id)))
      .filter((a): a is Row => Boolean(a));
    const classes = db.listClasses();
    const coverage = classCoverage(
      annotations.map((a) => ({ class_id: String(a.class_id) })),
      classes.map((c) => String(c.id)),
    );
    return c.json({
      dataset_id: ds.id,
      total: annotations.length,
      coverage,
      by_split: {
        train: items.filter((i) => i.split === "train").length,
        val: items.filter((i) => i.split === "val").length,
      },
    });
  });

  // ---------- active learning ----------
  v1.get("/active-learning", (c) => {
    const limit = Math.min(200, Math.max(1, Number(c.req.query("limit")) || 50));
    const events = db
      .listEvents()
      .filter((e) => e.status === "uncertain" || e.status === "detected")
      .slice(0, limit)
      .map((e) => ({
        kind: "event",
        id: String(e.id),
        label: `${e.type} · камера ${e.camera_id ?? "—"} · ${e.status}`,
        ts_utc: e.ts_utc,
        status: e.status,
      }));
    const annotations = db
      .listAnnotations()
      .filter((a) => a.confidence != null && Number(a.confidence) < 0.5)
      .slice(0, limit)
      .map((a) => ({
        kind: "annotation",
        id: String(a.id),
        label: `аннотация ${a.class_id} · confidence ${Number(a.confidence).toFixed(2)}`,
        video_id: a.video_id,
        start_ms: a.start_ms,
        end_ms: a.end_ms,
      }));
    return c.json({ items: [...events, ...annotations].slice(0, limit), total: events.length + annotations.length });
  });

  // ---------- experiments ----------
  v1.get("/experiments", (c) => {
    const items = db.listExperiments();
    return c.json({ items, total: items.length });
  });

  v1.post("/experiments", jsonBody(ExperimentCreateSchema), (c) => {
    const body = c.req.valid("json");
    if (!db.getDataset(body.dataset_id as string)) {
      throw new ApiError(404, "Датасет не найден");
    }
    const algorithm = (body.algorithm as string) ?? "logistic_regression";
    const exp = db.insertExperiment({
      dataset_id: body.dataset_id,
      base_model_id: body.base_model_id ?? "mediapipe-pose-lite",
      algorithm,
      status: "queued",
      params_json: JSON.stringify({ algorithm }),
    });
    const job = jobs.enqueue("train_baseline", { experiment_id: exp.id });
    return c.json({ experiment: exp, job });
  });

  v1.get("/experiments/:id", (c) => {
    const row = db.getExperiment(c.req.param("id"));
    if (!row) throw new ApiError(404, "Эксперимент не найден");
    return c.json(row);
  });

  // ---------- analytics / events / zones ----------
  v1.get("/analytics/summary", (c) => {
    const events = db.listEvents();
    const byStatus: Record<string, number> = {};
    for (const e of events) {
      const s = e.status as string;
      byStatus[s] = (byStatus[s] ?? 0) + 1;
    }
    return c.json({
      videos: db.listVideos().length,
      annotations: db.listAnnotations().length,
      events: events.length,
      events_by_status: byStatus,
      message: "Локальная аналитика. POS-сопоставление — при импорте чеков.",
    });
  });

  v1.post("/assistant/query", jsonBody(AssistantQuerySchema), (c) => {
    return c.json(answerQuestion(db, c.req.valid("json").question));
  });

  v1.get("/events", (c) => {
    const site = c.req.query("site_id");
    if (site) {
      const items = db.rows<Row>("SELECT * FROM events WHERE site_id=? ORDER BY ts_utc DESC LIMIT 200", site);
      return c.json({ items, total: items.length });
    }
    const items = db.listEvents(c.req.query("video_id"));
    return c.json({ items, total: items.length });
  });

  v1.patch("/events/:id", jsonBody(EventStatusSchema), (c) => {
    const id = c.req.param("id");
    const { status, note } = c.req.valid("json");
    const row = db.setEventStatus(id, status, note);
    if (!row) throw new ApiError(404, "Событие не найдено");
    return c.json(row);
  });

  v1.get("/events/export.csv", (c) => {
    const items = db.rows<Row>("SELECT * FROM events ORDER BY ts_utc DESC LIMIT 5000");
    const header = ["id", "type", "status", "camera_id", "ts_utc", "duration_ms", "payload_json"];
    const escape = (value: unknown): string => {
      const text = value === null || value === undefined ? "" : String(value);
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const lines = [header.join(",")];
    for (const row of items) {
      lines.push(header.map((key) => escape(row[key])).join(","));
    }
    return new Response(lines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="events.csv"',
        "Cache-Control": "no-store",
      },
    });
  });

  v1.post("/events/:id/clip", async (c) => {
    const event = db.one<Row>("SELECT * FROM events WHERE id=?", c.req.param("id"));
    if (!event) throw new ApiError(404, "Событие не найдено");
    if (!event.video_id) throw new ApiError(422, "Событие не привязано к записи — клип недоступен");
    const video = db.getVideo(String(event.video_id));
    if (!video) throw new ApiError(404, "Видео не найдено");
    const range = clipRange(
      event.start_ms as number | null,
      event.duration_ms as number | null,
      video.duration_ms as number | null,
    );
    const id = newId("clip_");
    const key = `clips/${id}.mp4`;
    const target = blob.path(key);
    mkdirSync(dirname(target), { recursive: true });
    await extractClip(blob.path(String(video.path_key)), target, range);
    const sha256 = createHash("sha256").update(readFileSync(target)).digest("hex");
    const manifest = {
      requested_start_ms: range.startMs,
      requested_end_ms: range.endMs,
      sha256,
      method: "ffmpeg -ss before -i -c copy; start may align to a keyframe",
    };
    return c.json(
      db.insertClip({
        id,
        event_id: event.id,
        video_id: video.id,
        path_key: key,
        start_ms: range.startMs,
        end_ms: range.endMs,
        sha256,
        manifest_json: JSON.stringify(manifest),
      }),
      201,
    );
  });

  v1.get("/clips", (c) => {
    const eventId = c.req.query("event_id");
    const items = db.listClips(eventId || undefined);
    return c.json({ items, total: items.length });
  });

  v1.get("/clips/:id/file", (c) => {
    const clip = db.getClip(c.req.param("id"));
    if (!clip) throw new ApiError(404, "Клип не найден");
    const path = blob.path(String(clip.path_key));
    if (!existsSync(path)) throw new ApiError(404, "Файл клипа отсутствует");
    const range = c.req.header("range");
    if (range) {
      const ranged = rangeResponse(path, "video/mp4", range);
      if (ranged) return ranged;
    }
    return fileResponse(path, "video/mp4", `clip-${clip.id}.mp4`);
  });

  v1.get("/events/:id/history", (c) => {
    const items = db.listEventHistory(c.req.param("id"));
    return c.json({ items, total: items.length });
  });

  v1.post("/events/batch", jsonBody(EventBatchSchema), (c) => {
    const { ids, status, note } = c.req.valid("json");
    const updated: string[] = [];
    const missing: string[] = [];
    for (const id of ids) {
      if (db.setEventStatus(id, status, note)) updated.push(id);
      else missing.push(id);
    }
    return c.json({ ok: true, updated, missing });
  });

  v1.get("/zones", (c) => {
    const raw = c.req.query("camera_id");
    const items = db.listZones(raw ? Number(raw) : undefined);
    return c.json({ items, total: items.length });
  });

  v1.put("/zones", jsonBody(ZoneSchema), (c) => {
    const body = c.req.valid("json");
    const row = db.upsertZone({
      id: body.id ?? null,
      camera_id: body.camera_id,
      name: body.name,
      purpose: body.purpose ?? null,
      audio_trigger: body.audio_trigger ?? false,
      polygon_json: JSON.stringify(body.polygon),
    });
    live.applyZones();
    return c.json(row);
  });

  v1.delete("/zones/:id", (c) => {
    db.deleteZone(c.req.param("id"));
    live.applyZones();
    return c.json({ ok: true });
  });

  // ---------- смены ----------
  v1.get("/shifts", (c) => {
    const site = c.req.query("site_id");
    const items = site
      ? db.rows<Row>("SELECT * FROM shifts WHERE site_id=? ORDER BY started_at DESC LIMIT 200", site)
      : db.listShifts();
    return c.json({ items, total: items.length });
  });

  v1.post("/shifts", jsonBody(ShiftCreateSchema), (c) => {
    const body = c.req.valid("json");
    return c.json(
      db.insertShift({ started_at: body.started_at ?? nowIso(), note: body.note ?? null }),
      201,
    );
  });

  v1.patch("/shifts/:id", jsonBody(ShiftPatchSchema), (c) => {
    const id = c.req.param("id");
    const shift = db.getShift(id);
    if (!shift) throw new ApiError(404, "Смена не найдена");
    const body = c.req.valid("json");
    if (body.ended_at || body.note !== undefined) {
      const updated = db.closeShift(id, body.ended_at ?? (shift.ended_at as string | null) ?? nowIso(), body.note);
      return c.json(updated);
    }
    return c.json(shift);
  });

  v1.get("/shifts/:id/summary", (c) => {
    const id = c.req.param("id");
    const shift = db.getShift(id);
    if (!shift) throw new ApiError(404, "Смена не найдена");
    const start = String(shift.started_at);
    const end = shift.ended_at ? String(shift.ended_at) : nowIso();
    const events = db.rows<{ status: string; c: number }>(
      "SELECT status, COUNT(*) AS c FROM events WHERE ts_utc>=? AND ts_utc<=? GROUP BY status",
      start,
      end,
    );
    const receipts = db.one<{ c: number; total: number | null }>(
      "SELECT COUNT(*) AS c, SUM(total) AS total FROM receipts WHERE ts_utc>=? AND ts_utc<=?",
      start,
      end,
    );
    const recon = db.rows<{ status: string; c: number }>(
      `SELECT r.status, COUNT(*) AS c FROM reconciliations r
       JOIN receipts rc ON rc.id = r.receipt_id
       WHERE rc.ts_utc>=? AND rc.ts_utc<=? GROUP BY r.status`,
      start,
      end,
    );
    const tracks = db.one<{ c: number }>(
      "SELECT COUNT(DISTINCT id) AS c FROM tracks WHERE last_seen>=? AND last_seen<=?",
      start,
      end,
    );
    return c.json({
      shift,
      window: { start, end },
      events: Object.fromEntries(events.map((row) => [row.status, row.c])),
      event_total: events.reduce((sum, row) => sum + row.c, 0),
      receipts: { count: receipts?.c ?? 0, total: receipts?.total ?? 0 },
      reconciliation: Object.fromEntries(recon.map((row) => [row.status, row.c])),
      tracks: tracks?.c ?? 0,
    });
  });

  // ---------- уведомления ----------
  v1.get("/alerts", (c) => {
    const items = db.listAlerts(c.req.query("status") || undefined);
    return c.json({ items, total: items.length });
  });

  v1.patch("/alerts/:id/ack", (c) => {
    const row = db.ackAlert(c.req.param("id"));
    if (!row) throw new ApiError(404, "Уведомление не найдено");
    return c.json(row);
  });

  v1.post("/alerts/run", (c) => {
    const created: Row[] = [];

    for (const source of listSources(db)) {
      if (!source.enabled) continue;
      const status = live.getStatusFor(source.id);
      if (status.running && status.camera_status === "connected") continue;
      const alert = db.insertAlert({
        kind: "camera_offline",
        severity: "warn",
        message: `Источник ${source.name} не в сети: ${status.camera_status}`,
        dedupe_key: `camera_offline:${source.id}`,
        payload_json: JSON.stringify({ source_id: source.id, status: status.camera_status }),
      });
      if (alert) created.push(alert);
    }

    const recon = db.one<{ total: number; uncertain: number }>(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status IN ('uncertain','unmatched') THEN 1 ELSE 0 END) AS uncertain
       FROM reconciliations`,
    );
    if (recon && recon.total >= 5 && (recon.uncertain ?? 0) / recon.total > 0.3) {
      const alert = db.insertAlert({
        kind: "reconciliation_uncertain",
        severity: "warn",
        message: `Доля несопоставленных чеков ${Math.round((recon.uncertain / recon.total) * 100)}% — нужно решение`,
        dedupe_key: "reconciliation_uncertain",
        payload_json: JSON.stringify(recon),
      });
      if (alert) created.push(alert);
    }

    const failed = db.one<{ c: number }>(
      "SELECT COUNT(*) AS c FROM jobs WHERE status='error' AND updated_at>=?",
      new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    );
    if ((failed?.c ?? 0) > 0) {
      const alert = db.insertAlert({
        kind: "job_failed",
        severity: "err",
        message: `Ошибок заданий за сутки: ${failed?.c}`,
        dedupe_key: "job_failed",
        payload_json: JSON.stringify(failed),
      });
      if (alert) created.push(alert);
    }

    return c.json({ ok: true, created: created.length, items: created });
  });

  // ---------- POS ----------
  v1.post("/pos/import", async (c) => {
    let payload: unknown;
    try {
      payload = await c.req.json();
    } catch {
      throw new ApiError(400, "Ожидается JSON с чеками");
    }
    let receipts;
    try {
      receipts = parseReceipts(payload);
    } catch (err) {
      throw new ApiError(400, err instanceof Error ? err.message : "Некорректный формат чеков");
    }
    const imported: Row[] = [];
    let skipped = 0;
    for (const receipt of receipts) {
      const row = db.insertReceipt(receipt as unknown as Row);
      if (row) imported.push(row);
      else skipped += 1;
    }
    return c.json({ ok: true, imported: imported.length, skipped, items: imported }, 201);
  });

  v1.post("/reconciliations/run", (c) => {
    const receipts = db.listReceipts(1000);
    const events = db.rows<{ id: string; type: string; ts_utc: string | null; duration_ms: number | null }>(
      "SELECT id, type, ts_utc, duration_ms FROM events ORDER BY ts_utc DESC LIMIT 5000",
    );
    const counts = { matched: 0, uncertain: 0, unmatched: 0 };
    for (const receipt of receipts) {
      const match = suggestMatch(
        { id: String(receipt.id), ts_utc: String(receipt.ts_utc) },
        events,
      );
      counts[match.status] += 1;
      db.upsertReconciliation({
        receipt_id: receipt.id,
        event_id: match.eventId,
        status: match.status,
        band: match.band,
        reason: match.reason,
      });
    }
    return c.json({ ok: true, receipts: receipts.length, ...counts });
  });

  v1.get("/reconciliations", (c) => {
    const items = db.listReconciliations();
    return c.json({ items, total: items.length });
  });

  v1.patch("/reconciliations/:id", jsonBody(ReconcilePatchSchema), (c) => {
    const id = c.req.param("id");
    const row = db.getReconciliation(id);
    if (!row) throw new ApiError(404, "Сверка не найдена");
    const body = c.req.valid("json");
    const updated = db.upsertReconciliation({
      receipt_id: row.receipt_id,
      event_id: body.event_id ?? row.event_id,
      status: body.status,
      band: row.band,
      reason: row.reason,
    });
    return c.json(updated);
  });

  v1.get("/reports/reconciliation", (c) => {
    const rows = db.listReconciliations();
    return c.json({
      summary: summarizeReconciliation(
        rows.map((row) => ({
          status: String(row.status),
          receipt_ts: row.receipt_ts as string | null,
          event_ts: row.event_ts as string | null,
          event_duration_ms: row.event_duration_ms as number | null,
        })),
      ),
      unmatched: rows
        .filter((row) => row.status === "unmatched" || row.status === "uncertain")
        .slice(0, 20),
    });
  });

  v1.get("/receipts", (c) => {
    const site = c.req.query("site_id");
    const items = site
      ? db.rows<Row>("SELECT * FROM receipts WHERE site_id=? ORDER BY ts_utc DESC LIMIT 200", site)
      : db.listReceipts(Number(c.req.query("limit")) || 200);
    return c.json({ items, total: items.length });
  });

  // ---------- jobs ----------
  v1.get("/jobs", (c) => {
    const items = db.listJobs();
    return c.json({ items, total: items.length });
  });

  v1.get("/jobs/:id", (c) => {
    const row = db.getJob(c.req.param("id"));
    if (!row) throw new ApiError(404, "Задание не найдено");
    return c.json(row);
  });

  // ---------- settings ----------
  v1.get("/settings", (c) => c.json(settingsPayload(config.settings)));

  v1.patch("/settings", jsonBody(SettingsPatchSchema), (c) => {
    const body = c.req.valid("json");
    const next = { ...config.settings };
    if (body.analysis_fps !== undefined) next.analysisFps = body.analysis_fps;
    if (body.stream_jpeg_quality !== undefined) next.streamJpegQuality = body.stream_jpeg_quality;
    if (body.process_width !== undefined) next.processWidth = body.process_width;
    if (body.process_height !== undefined) next.processHeight = body.process_height;
    if (body.stream_max_fps !== undefined) next.streamMaxFps = body.stream_max_fps;
    if (body.retention_video_days !== undefined) next.videoRetentionDays = body.retention_video_days;
    if (body.retention_clip_days !== undefined) next.clipRetentionDays = body.retention_clip_days;
    if (body.num_poses !== undefined) next.numPoses = body.num_poses;
    if (body.min_detection !== undefined) next.minDetection = body.min_detection;
    if (body.min_presence !== undefined) next.minPresence = body.min_presence;
    if (body.min_tracking !== undefined) next.minTracking = body.min_tracking;
    if (body.num_hands !== undefined) next.numHands = body.num_hands;
    if (body.hands_enabled !== undefined) next.handsEnabled = body.hands_enabled;
    if (body.hand_overlay !== undefined) next.handOverlay = body.hand_overlay;
    if (body.objects_enabled !== undefined) next.objectsEnabled = body.objects_enabled;
    if (body.object_min_score !== undefined) next.objectMinScore = body.object_min_score;
    if (body.object_every_n !== undefined) next.objectEveryN = body.object_every_n;
    if (body.hand_min_detection !== undefined) next.handMinDetection = body.hand_min_detection;
    if (body.hand_min_presence !== undefined) next.handMinPresence = body.hand_min_presence;
    if (body.hand_min_tracking !== undefined) next.handMinTracking = body.hand_min_tracking;
    if (body.delegate !== undefined) next.delegate = body.delegate;
    if (body.event_dwell_ms !== undefined) next.eventDwellMs = body.event_dwell_ms;
    if (body.event_debounce_ms !== undefined) next.eventDebounceMs = body.event_debounce_ms;
    if (body.hysteresis_in !== undefined) next.hysteresisIn = body.hysteresis_in;
    if (body.hysteresis_out !== undefined) next.hysteresisOut = body.hysteresis_out;
    if (body.event_cooldown_ms !== undefined) next.eventCooldownMs = body.event_cooldown_ms;
    if (body.event_merge_gap_ms !== undefined) next.eventMergeGapMs = body.event_merge_gap_ms;
    if (body.pose_overlay !== undefined) next.poseOverlay = body.pose_overlay;
    if (body.show_points !== undefined) next.showPoints = body.show_points;

    if (!validAspect(next.processWidth, next.processHeight)) {
      throw new ApiError(
        422,
        `Соотношение сторон кадра должно быть в пределах 4:3 … 21:9 (сейчас ${next.processWidth}×${next.processHeight})`,
      );
    }

    config.settings = next;
    live.applySettings();
    const modelKeys = ["num_poses", "min_detection", "min_presence", "min_tracking", "num_hands", "hands_enabled", "objects_enabled", "object_min_score", "object_every_n", "hand_min_detection", "hand_min_presence", "hand_min_tracking", "delegate"];
    if (Object.keys(body).some((key) => modelKeys.includes(key))) {
      for (const source of listSources(db)) {
        if (live.getStatusFor(source.id).running) live.restart(source.id);
      }
    }

    const persisted: Record<string, unknown> = {};
    for (const [apiKey, value] of Object.entries(body)) {
      if (value !== undefined) persisted[apiKey] = String(value);
    }
    if (Object.keys(persisted).length > 0) db.setSettings(persisted);
    return c.json(settingsPayload(config.settings));
  });

  return v1;
}

