/** Мосты к Python-воркерам камер: JPEG-кадры (stdout) + метрики (stderr). */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { loadavg } from "node:os";
import { resolve } from "node:path";

import { ActivityEngine } from "./activity.js";
import type { Config } from "./config.js";
import { FrameParser } from "./frame_parser.js";
import { InteractionEngine } from "./interaction_engine.js";
import { ObjectTracker } from "./object_tracker.js";
import { allocateRingMb, RingBuffer, type RingFrame } from "./ringbuffer.js";
import { pythonBin, REPO_ROOT, toolPath } from "./python.js";

const META_PREFIX = "#META#";

const STALE_FRAME_MS = 15_000;
const WATCHDOG_INTERVAL_MS = 3_000;

/** Воркер превысил лимит памяти — его нужно перезапустить. */
export function shouldRestartForMemory(rssMb: number, limitMb: number): boolean {
  return Number.isFinite(rssMb) && Number.isFinite(limitMb) && limitMb > 0 && rssMb > limitMb;
}

interface WorkerMetrics {
  camera_id?: number;
  status?: string;
  people?: number;
  src_fps?: number;
  proc_fps?: number;
  inference_ms?: number;
  rss_mb?: number;
  zones?: string[];
  tracks?: number;
  error?: string | null;
  hands_error?: string;
  hands?: string;
  hands_delegate?: string;
  objects?: string;
  objects_model?: string;
  objects_error?: string;
  model_switched?: string;
}

export type CameraLogLevel = "debug" | "info" | "warn" | "error";

export interface ZoneDef {
  id: string;
  name?: string;
  purpose?: string;
  polygon: number[][];
}

export interface Track {
  id: string;
  bbox: number[];
  confirmed?: boolean;
}

export interface LiveDeps {
  zones?: (cameraId: number) => ZoneDef[];
  onZone?: (cameraId: number, zoneId: string, present: boolean) => void;
  onTracks?: (cameraId: number, tracks: Track[]) => void;
  onInteractions?: (cameraId: number, events: unknown[]) => void;
  onActivity?: (cameraId: number, events: unknown[]) => void;
  onLog?: (
    cameraId: number,
    level: CameraLogLevel,
    event: string,
    message: string,
    meta?: Record<string, unknown>,
  ) => void;
}

export interface LiveStatus {
  camera_id: number;
  camera_status: string;
  model_status: string;
  running: boolean;
  people: number;
  src_fps: number;
  proc_fps: number;
  inference_ms: number;
  memory_mb: number;
  load: number;
  pose_overlay: boolean;
  show_points: boolean;
  last_frame_at: number | null;
  frame_age_ms: number | null;
  reconnect_count: number;
  error: string | null;
}

export class LiveBridge {
  private child: ChildProcessWithoutNullStreams | null = null;
  private readonly parser = new FrameParser(8 * 1024 * 1024);
  private stderrBuf = "";
  private latest: Buffer | null = null;
  private seq = 0;
  private metrics: WorkerMetrics = {};
  private modelStatus = "unloaded";
  private expectedStop = false;
  private lastFrameAt: number | null = null;
  private latestTracks: Track[] = [];
  private latestFrameTs: number | null = null;
  private lastTrackPersist = 0;
  private reconnects = 0;
  private startedAt: number | null = null;
  private watchdog: NodeJS.Timeout | null = null;
  readonly ring: RingBuffer;
  private readonly objectTracker = new ObjectTracker();
  private readonly interactionEngine = new InteractionEngine();
  private readonly activityEngine = new ActivityEngine();
  private zoneCache: ZoneDef[] = [];
  private zonesFetchedAt = 0;
  private lastLoggedStatus = "";
  private lastFrameLogAt = 0;
  private lastInvalidFrameLogAt = 0;
  private invalidFrames = 0;

  private readonly zoneInside = new Set<string>();
  private readonly zoneEnter = new Map<string, number>();
  private readonly zoneExit = new Map<string, number>();

  constructor(
    private readonly config: Config,
    private readonly cameraId: number = 1,
    private readonly deps: LiveDeps = {},
    ringMaxMb?: number,
    private profile: "full" | "lite" = "full",
  ) {
    this.ring = new RingBuffer(
      config.ringSeconds * 1000,
      (ringMaxMb ?? config.ringMaxMb) * 1024 * 1024,
    );
  }

  ringFrame(fid: number): RingFrame | undefined {
    return this.ring.get(fid);
  }

  getJpeg(): Buffer | null {
    return this.latest;
  }

  getSeq(): number {
    return this.seq;
  }

  latestMeta(): Record<string, unknown> | null {
    const meta = this.ring.latest()?.meta;
    return meta && typeof meta === "object" ? (meta as Record<string, unknown>) : null;
  }

  getTracks(): { items: Track[]; ts: number | null } {
    return { items: this.latestTracks, ts: this.latestFrameTs };
  }

  isRunning(): boolean {
    return this.child !== null && this.child.exitCode === null;
  }

  start(): void {
    if (this.isRunning()) return;
    this.expectedStop = false;
    this.metrics = { status: "starting", camera_id: this.cameraId };
    this.modelStatus = "loading";
    this.lastFrameAt = null;
    this.lastFrameLogAt = 0;
    this.log("info", "worker_start", "Запуск воркера камеры");
    const effective = this.effectiveSettings();
    const env = {
      ...process.env,
      CAMERA_URLS: JSON.stringify(this.config.cameraUrls),
      CAMERA_ID: String(this.cameraId),
      MODEL_PATH: resolve(REPO_ROOT, this.config.modelPath),
      NUM_POSES: String(effective.numPoses),
      MIN_DETECTION: String(effective.minDetection),
      MIN_PRESENCE: String(effective.minPresence),
      MIN_TRACKING: String(effective.minTracking),
      NUM_HANDS: String(effective.numHands),
      HANDS_ENABLED: effective.handsEnabled ? "1" : "0",
      HAND_OVERLAY: effective.handOverlay ? "1" : "0",
      HAND_MIN_DETECTION_CONFIDENCE: String(effective.handMinDetection),
      HAND_MIN_PRESENCE_CONFIDENCE: String(effective.handMinPresence),
      HAND_MIN_TRACKING_CONFIDENCE: String(effective.handMinTracking),
      OBJECTS_ENABLED: this.profile === "full" && effective.objectsEnabled ? "1" : "0",
      OBJECT_MODEL_PATH: process.env.OBJECT_MODEL_PATH ?? resolve(REPO_ROOT, "models/efficientdet_lite0.tflite"),
      OBJECT_MIN_SCORE: String(effective.objectMinScore),
      OBJECT_EVERY_N: String(effective.objectEveryN),
      MP_DELEGATE: effective.delegate,
      ...this.workerEnv(),
    };
    const child = spawn(pythonBin(), [toolPath("stream_worker.py")], {
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child = child;
    this.startedAt = Date.now();
    child.stdout.on("data", (chunk: Buffer) => this.onStdout(chunk));
    child.stderr.on("data", (chunk: Buffer) => this.onStderr(chunk));
    child.on("exit", (code) => {
      this.child = null;
      this.modelStatus = "unloaded";
      this.metrics.status = this.expectedStop ? "stopped" : "error";
      if (!this.expectedStop && code !== 0) {
        this.metrics.error = `Python worker exited with code ${code}`;
      }
      this.log(
        this.expectedStop || code === 0 ? "info" : "error",
        "worker_exit",
        `Воркер завершился: code=${code ?? "signal"}, expected=${this.expectedStop}`,
        { code, expected: this.expectedStop },
      );
      this.clearWatchdog();
    });
    this.startWatchdog();
    this.applyZones();
  }

  stop(): void {
    this.expectedStop = true;
    this.clearWatchdog();
    this.flushActivities();
    this.log("info", "worker_stop", "Остановка воркера камеры");
    if (!this.child) return;
    this.send({ stop: true });
    const child = this.child;
    setTimeout(() => {
      if (child.exitCode === null) child.kill("SIGKILL");
    }, 1500).unref();
    this.metrics.status = "stopped";
  }

  /** Перезапуск воркера без перезапуска API (используется сторожем и кнопкой «Перезапустить»). */
  restart(reason = "manual"): void {
    this.reconnects += 1;
    const wasRunning = this.isRunning();
    this.expectedStop = true;
    this.clearWatchdog();
    this.flushActivities();
    this.log("warn", "worker_restart", `Перезапуск воркера: ${reason}`, {
      reason,
      reconnects: this.reconnects,
    });
    const child = this.child;
    if (child) {
      try {
        child.kill("SIGKILL");
      } catch {
        /* уже завершён */
      }
      this.child = null;
    }
    if (!wasRunning && this.metrics.status === "stopped") return;
    setTimeout(() => {
      if (!this.isRunning()) {
        this.expectedStop = false;
        this.start();
      }
    }, 500).unref();
  }

  applySettings(): void {
    this.send(this.settingsMessage());
  }

  applyZones(): void {
    this.zonesFetchedAt = Date.now();
    this.zoneCache = this.fetchZones();
    this.send({ zones: this.zoneCache });
  }

  setModelPath(path: string): void {
    this.send({ model_path: path });
  }

  private flushActivities(): void {
    const events = this.activityEngine.flush(Date.now());
    if (events.length > 0) this.deps.onActivity?.(this.cameraId, events);
  }

  private fetchZones(): ZoneDef[] {
    try {
      return this.deps.zones?.(this.cameraId) ?? [];
    } catch {
      return [];
    }
  }

  private zonesList(): ZoneDef[] {
    if (Date.now() - this.zonesFetchedAt > 5_000) {
      this.zoneCache = this.fetchZones();
      this.zonesFetchedAt = Date.now();
    }
    return this.zoneCache;
  }

  private zoneAt(point: number[] | undefined): ZoneDef | null {
    if (!point || point.length < 2) return null;
    for (const zone of this.zonesList()) {
      const [x, y] = point;
      let inside = false;
      for (let i = 0, j = zone.polygon.length - 1; i < zone.polygon.length; j = i, i += 1) {
        const [xi, yi] = zone.polygon[i] ?? [];
        const [xj, yj] = zone.polygon[j] ?? [];
        if (yi === undefined || yj === undefined) continue;
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) return zone;
    }
    return null;
  }

  getStatus(): LiveStatus {
    const status = this.metrics.status ?? (this.isRunning() ? "starting" : "stopped");
    const frameAge = this.lastFrameAt === null ? null : Date.now() - this.lastFrameAt;
    return {
      camera_id: this.metrics.camera_id ?? this.cameraId,
      camera_status: status,
      model_status: this.modelStatus,
      running: this.isRunning(),
      people: this.metrics.people ?? 0,
      src_fps: this.metrics.src_fps ?? 0,
      proc_fps: this.metrics.proc_fps ?? 0,
      inference_ms: this.metrics.inference_ms ?? 0,
      memory_mb: this.metrics.rss_mb ?? 0,
      load: loadavg()[0] ?? 0,
      pose_overlay: this.config.settings.poseOverlay,
      show_points: this.config.settings.showPoints,
      last_frame_at: this.lastFrameAt,
      frame_age_ms: frameAge,
      reconnect_count: this.reconnects,
      error: this.metrics.error ?? null,
    };
  }

  private startWatchdog(): void {
    this.clearWatchdog();
    this.watchdog = setInterval(() => {
      if (!this.isRunning()) return;
      const now = Date.now();
      const threshold = STALE_FRAME_MS * Math.min(this.reconnects + 1, 4);
      const stale = this.lastFrameAt === null
        ? this.startedAt !== null && now - this.startedAt > threshold
        : now - this.lastFrameAt > threshold;
      if (stale) {
        this.metrics.error = "Поток не отдаёт кадры — воркер перезапущен";
        this.restart("stale");
        return;
      }
      if (shouldRestartForMemory(Number(this.metrics.rss_mb ?? 0), this.config.maxWorkerRssMb)) {
        this.metrics.error = `Воркер превысил лимит памяти ${this.config.maxWorkerRssMb} МБ — перезапуск`;
        this.log("warn", "worker_memory", `RSS ${this.metrics.rss_mb} МБ > ${this.config.maxWorkerRssMb} МБ`, {
          rss_mb: this.metrics.rss_mb,
          limit_mb: this.config.maxWorkerRssMb,
        });
        this.restart("memory");
      }
    }, WATCHDOG_INTERVAL_MS);
    this.watchdog.unref();
  }

  private clearWatchdog(): void {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
  }

  /** Гистерезис: вход после 2 кадров, выход после 4 — защита от дребезга детекции. */
  private handleZones(present: string[]): void {
    const now = new Set(present.filter((id) => typeof id === "string"));
    const ids = new Set<string>([...now, ...this.zoneInside]);
    for (const zoneId of ids) {
      if (now.has(zoneId)) {
        this.zoneExit.set(zoneId, 0);
        if (this.zoneInside.has(zoneId)) continue;
        const streak = (this.zoneEnter.get(zoneId) ?? 0) + 1;
        this.zoneEnter.set(zoneId, streak);
        if (streak >= this.config.settings.hysteresisIn) {
          this.zoneInside.add(zoneId);
          this.zoneEnter.set(zoneId, 0);
          this.deps.onZone?.(this.cameraId, zoneId, true);
        }
      } else if (this.zoneInside.has(zoneId)) {
        const streak = (this.zoneExit.get(zoneId) ?? 0) + 1;
        this.zoneExit.set(zoneId, streak);
        if (streak >= this.config.settings.hysteresisOut) {
          this.zoneInside.delete(zoneId);
          this.zoneExit.set(zoneId, 0);
          this.deps.onZone?.(this.cameraId, zoneId, false);
        }
      }
    }
  }

  private workerEnv(): Record<string, string> {
    const s = this.config.settings;
    return {
      ANALYSIS_FPS: String(s.analysisFps),
      PROCESS_WIDTH: String(s.processWidth),
      PROCESS_HEIGHT: String(s.processHeight),
      JPEG_QUALITY: String(s.streamJpegQuality),
      POSE_OVERLAY: s.poseOverlay ? "1" : "0",
      SHOW_POINTS: s.showPoints ? "1" : "0",
    };
  }

  /** Сообщение воркеру (stdin) — ключи в нижнем регистре, как в Commands.apply. */
  private effectiveSettings() {
    const s = this.config.settings;
    if (this.profile === "full") return s;
    return {
      ...s,
      analysisFps: Math.min(s.analysisFps, 8),
      processWidth: 640,
      processHeight: 360,
      numPoses: 1,
      numHands: 1,
      objectsEnabled: false,
      objectEveryN: Math.max(s.objectEveryN, 10),
    };
  }

  setProfile(profile: "full" | "lite"): void {
    if (this.profile === profile) return;
    this.profile = profile;
    this.log("info", "profile", `Профиль камеры: ${profile}`);
    this.applySettings();
    if (this.isRunning()) this.restart("profile");
  }

  private settingsMessage(): Record<string, unknown> {
    const s = this.effectiveSettings();
    return {
      analysis_fps: s.analysisFps,
      process_width: s.processWidth,
      process_height: s.processHeight,
      jpeg_quality: s.streamJpegQuality,
      pose_overlay: s.poseOverlay,
      show_points: s.showPoints,
      num_poses: s.numPoses,
      min_detection: s.minDetection,
      min_presence: s.minPresence,
      min_tracking: s.minTracking,
      num_hands: s.numHands,
      hand_overlay: s.handOverlay,
      hand_min_detection: s.handMinDetection,
      hand_min_presence: s.handMinPresence,
      hand_min_tracking: s.handMinTracking,
      delegate: s.delegate,
    };
  }

  private log(
    level: CameraLogLevel,
    event: string,
    message: string,
    meta?: Record<string, unknown>,
  ): void {
    try {
      this.deps.onLog?.(this.cameraId, level, event, message, meta);
    } catch {
      /* логирование не должно ронять поток */
    }
  }

  private send(msg: Record<string, unknown>): void {
    if (!this.child || this.child.exitCode !== null) return;
    try {
      this.child.stdin.write(JSON.stringify(msg) + "\n");
    } catch {
      /* поток уже закрыт */
    }
  }

  private onStdout(chunk: Buffer): void {
    for (const payload of this.parser.push(chunk)) this.handlePayload(payload);
  }

  private handlePayload(payload: Buffer): void {
    const parsed = this.parsePayload(payload);
    const clean = parsed.clean;
    const isJpeg =
      clean.length > 4 &&
      clean[0] === 0xff &&
      clean[1] === 0xd8 &&
      clean[clean.length - 2] === 0xff &&
      clean[clean.length - 1] === 0xd9;
    if (!isJpeg) {
      const now = Date.now();
      this.invalidFrames += 1;
      this.metrics.error = "Поток отдал не JPEG-кадр";
      if (now - this.lastInvalidFrameLogAt > 5_000) {
        this.log("error", "invalid_frame", `Некорректный JPEG: len=${clean.length}`, {
          head: clean.subarray(0, 16).toString("hex"),
          header: Boolean(parsed.header),
          consecutive: this.invalidFrames,
        });
        this.lastInvalidFrameLogAt = now;
      }
      if (this.invalidFrames >= 3) {
        this.invalidFrames = 0;
        this.log("error", "invalid_frame_restart", "Три битых кадра подряд - перезапуск воркера");
        this.restart("invalid_frames");
      }
      return;
    }
    this.invalidFrames = 0;
    this.latest = parsed.jpeg;
    const frameFid = parsed.header?.fid ?? this.seq + 1;
    const wallMs = parsed.header?.wall_ms ?? Date.now();
    const now = Date.now();
    if (this.lastFrameLogAt === 0) {
      this.log("info", "first_frame", `Первый кадр камеры ${this.cameraId}`, { fid: frameFid });
    } else if (now - this.lastFrameLogAt > 5_000) {
      this.log("warn", "frame_gap", `Разрыв кадров ${now - this.lastFrameLogAt} мс`, {
        gap_ms: now - this.lastFrameLogAt,
        fid: frameFid,
      });
    }
    this.lastFrameLogAt = now;
    this.ring.push({
      fid: frameFid,
      ts_ms: parsed.header?.ts_ms ?? Date.now(),
      wall_ms: wallMs,
      jpeg: parsed.clean,
      meta: parsed.header ?? null,
    });
    if (parsed.header) {
      if (Array.isArray(parsed.header.tracks)) this.latestTracks = parsed.header.tracks;
      const rawObjects = (parsed.header as { objects?: Array<{ label: string; score: number; bbox: number[] }> }).objects;
      const hands = Array.isArray((parsed.header as { hands?: unknown[] }).hands)
        ? ((parsed.header as { hands: Array<{ kp: number[] }> }).hands)
        : [];
      let normalized: Array<{ id: string; label: string; score: number; bbox: number[]; misses: number }> = [];
      if (Array.isArray(rawObjects)) {
        const tracked = this.objectTracker.update(
          rawObjects.map((item) => ({
            label: item.label,
            score: item.score,
            bbox: [item.bbox[0], item.bbox[1], item.bbox[0] + item.bbox[2], item.bbox[1] + item.bbox[3]],
          })),
          wallMs,
        );
        normalized = tracked.map((track: { id: string; label: string; score: number; bbox: number[]; misses: number }) => ({
          id: track.id, label: track.label, score: track.score, bbox: track.bbox, misses: track.misses,
        }));
        (parsed.header as { objects?: unknown }).objects = normalized;
        const interactions = this.interactionEngine
          .update(
            wallMs,
            normalized.map((t) => ({ id: t.id, label: t.label, score: t.score, bbox: t.bbox as [number, number, number, number] })),
            hands,
          )
          .map((event) => ({
            ...event,
            zone_id: this.zoneAt(event.to ?? event.from)?.id ?? null,
          }));
        (parsed.header as { interactions?: unknown }).interactions = interactions;
        if (interactions.length > 0) this.deps.onInteractions?.(this.cameraId, interactions);
      }
      const poses = Array.isArray((parsed.header as { poses?: unknown[] }).poses)
        ? ((parsed.header as { poses: Array<{ kp: number[] }> }).poses)
        : [];
      const activities = this.activityEngine.update(wallMs, {
        objects: normalized.map((object) => ({ label: object.label, bbox: object.bbox })),
        hands,
        poses,
        zones: this.zonesList(),
      });
      if (activities.length > 0) this.deps.onActivity?.(this.cameraId, activities);
      if (typeof parsed.header.ts_ms === "number") this.latestFrameTs = parsed.header.ts_ms;
      const now = Date.now();
      if (this.latestTracks.length > 0 && now - this.lastTrackPersist > 1000) {
        this.lastTrackPersist = now;
        this.deps.onTracks?.(this.cameraId, this.latestTracks);
      }
    }
    this.seq += 1;
    this.lastFrameAt = Date.now();
    this.metrics.tracks = this.latestTracks.filter((t) => t.confirmed).length;
    if (this.metrics.error) this.metrics.error = null;
  }

  /** Разбор [длина JSON][JSON][JPEG]; при ошибке считаем payload целиком JPEG. */
  private parsePayload(payload: Buffer): {
    header: { tracks?: Track[]; ts_ms?: number; fid?: number; wall_ms?: number; poses?: unknown[]; sizes?: { clean?: number; burned?: number } } | null;
    jpeg: Buffer;
    clean: Buffer;
  } {
    if (payload.length >= 5 && payload[4] === 0x7b) {
      const headerLen = payload.readUInt32BE(0);
      if (headerLen > 0 && headerLen <= payload.length - 4) {
        try {
          const header = JSON.parse(payload.subarray(4, 4 + headerLen).toString("utf8")) as {
            tracks?: Track[];
            ts_ms?: number;
            fid?: number;
            wall_ms?: number;
            poses?: unknown[];
            sizes?: { clean?: number; burned?: number };
          };
          const body = payload.subarray(4 + headerLen);
          const cleanLen = Number(header.sizes?.clean ?? body.length);
          const burnedLen = Number(header.sizes?.burned ?? 0);
          const clean = Buffer.from(body.subarray(0, cleanLen));
          const burned = burnedLen > 0 ? Buffer.from(body.subarray(cleanLen, cleanLen + burnedLen)) : null;
          return { header, jpeg: burned ?? clean, clean };
        } catch {
          /* не JSON — старый формат */
        }
      }
    }
    const copy = Buffer.from(payload);
    return { header: null, jpeg: copy, clean: copy };
  }

  private onStderr(chunk: Buffer): void {
    this.stderrBuf += chunk.toString("utf8");
    let idx = this.stderrBuf.indexOf("\n");
    while (idx >= 0) {
      const line = this.stderrBuf.slice(0, idx).trim();
      this.stderrBuf = this.stderrBuf.slice(idx + 1);
      if (line.startsWith(META_PREFIX)) {
        try {
          const meta = JSON.parse(line.slice(META_PREFIX.length)) as WorkerMetrics;
          this.metrics = { ...this.metrics, ...meta };
          if (meta.status === "connected") this.modelStatus = "loaded";
          if (Array.isArray(meta.zones)) this.handleZones(meta.zones);
          if (meta.status && meta.status !== this.lastLoggedStatus) {
            this.log(
              meta.status === "connected" ? "info" : "warn",
              "status",
              meta.status,
              { status: meta.status, src_fps: meta.src_fps, proc_fps: meta.proc_fps, rss_mb: meta.rss_mb },
            );
            this.lastLoggedStatus = meta.status;
          }
          if (meta.error) {
            this.log("error", "worker_error", String(meta.error), { error: meta.error });
          }
          if (meta.hands === "loaded") {
            this.log("info", "hands_loaded", "Hand Landmarker загружен", {
              delegate: meta.hands_delegate,
            });
          }
          if (meta.objects === "loaded") {
            this.log("info", "objects_loaded", "Object Detector загружен", {
              model: meta.objects_model,
            });
          }
          if (meta.hands_error) {
            this.log("error", "hands_error", String(meta.hands_error));
          }
          if (meta.objects_error) {
            this.log("error", "objects_error", String(meta.objects_error));
          }
          if (meta.model_switched) {
            this.log("info", "model_switched", `Модель: ${meta.model_switched}`);
          }
        } catch {
          /* некорректная метрика — пропускаем */
        }
      } else if (line.length > 0 && process.env.DEBUG_PY === "1") {
        console.error("[py]", line);
      }
      idx = this.stderrBuf.indexOf("\n");
    }
  }
}

/** Пул воркеров: один процесс на камеру, плюс «основная» камера для легаси-эндпоинтов. */
export class WorkerPool {
  private readonly bridges = new Map<number, LiveBridge>();
  private primaryId = 1;

  constructor(
    private readonly config: Config,
    private readonly deps: LiveDeps = {},
  ) {}

  bridge(id: number): LiveBridge {
    let bridge = this.bridges.get(id);
    if (!bridge) {
      const perCamera = allocateRingMb(
        this.config.ringTotalMb,
        Object.keys(this.config.cameraUrls).length,
      );
      bridge = new LiveBridge(
        this.config,
        id,
        this.deps,
        perCamera,
        id === this.primaryId ? "full" : "lite",
      );
      this.bridges.set(id, bridge);
    }
    return bridge;
  }

  start(id: number = this.primaryId): void {
    this.primaryId = id;
    const bridge = this.bridge(id);
    bridge.start();
  }

  /** Полный MediaPipe-профиль только у выбранной камеры, остальные - lite. */
  focus(id: number): void {
    this.primaryId = id;
    this.bridge(id).setProfile("full");
    for (const [bridgeId, bridge] of this.bridges) {
      if (bridgeId !== id) bridge.setProfile("lite");
    }
  }

  stop(id?: number): void {
    if (id === undefined) {
      for (const bridge of this.bridges.values()) bridge.stop();
      return;
    }
    this.bridges.get(id)?.stop();
  }

  restart(id: number): void {
    this.bridge(id).restart();
  }

  switchCamera(id: number): void {
    if (this.bridge(id).isRunning()) {
      this.primaryId = id;
      return;
    }
    this.start(id);
  }

  applySettings(): void {
    for (const bridge of this.bridges.values()) bridge.applySettings();
  }

  applyZones(): void {
    for (const bridge of this.bridges.values()) bridge.applyZones();
  }

  setModelPath(id: number, path: string): void {
    this.bridge(id).setModelPath(path);
  }

  getStatus(): LiveStatus {
    return this.bridge(this.primaryId).getStatus();
  }

  getStatusFor(id: number): LiveStatus {
    return this.bridges.get(id)?.getStatus() ?? this.bridge(id).getStatus();
  }

  getJpeg(id?: number): Buffer | null {
    return this.bridge(id ?? this.primaryId).getJpeg();
  }

  getSeq(id?: number): number {
    return this.bridge(id ?? this.primaryId).getSeq();
  }

  latestMeta(id?: number): Record<string, unknown> | null {
    return this.bridges.get(id ?? this.primaryId)?.latestMeta() ?? null;
  }

  getTracks(id?: number): { items: Track[]; ts: number | null } {
    return this.bridge(id ?? this.primaryId).getTracks();
  }

  isRunning(id?: number): boolean {
    return this.bridges.get(id ?? this.primaryId)?.isRunning() ?? false;
  }

  stopAll(): void {
    this.stop();
  }
}
