/** Мост к Python-воркеру камеры: JPEG-кадры (stdout) + метрики (stderr). */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { loadavg } from "node:os";
import { resolve } from "node:path";

import type { Config } from "./config.js";
import { pythonBin, REPO_ROOT, toolPath } from "./python.js";

const META_PREFIX = "#META#";
const FRAME_HEADER = 4;

interface WorkerMetrics {
  camera_id?: number;
  status?: string;
  people?: number;
  src_fps?: number;
  proc_fps?: number;
  inference_ms?: number;
  rss_mb?: number;
  error?: string | null;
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
  error: string | null;
}

export class LiveBridge {
  private child: ChildProcessWithoutNullStreams | null = null;
  private stdoutBuf = Buffer.alloc(0);
  private stderrBuf = "";
  private latest: Buffer | null = null;
  private seq = 0;
  private metrics: WorkerMetrics = {};
  private cameraId: number;
  private modelStatus = "unloaded";
  private expectedStop = false;

  constructor(private readonly config: Config) {
    this.cameraId = 1;
  }

  getJpeg(): Buffer | null {
    return this.latest;
  }

  getSeq(): number {
    return this.seq;
  }

  isRunning(): boolean {
    return this.child !== null && this.child.exitCode === null;
  }

  start(cameraId?: number): void {
    if (cameraId !== undefined) this.cameraId = cameraId;
    if (this.isRunning()) {
      this.send({ camera_id: this.cameraId });
      return;
    }
    this.expectedStop = false;
    this.metrics = { status: "starting", camera_id: this.cameraId };
    this.modelStatus = "loading";
    const env = {
      ...process.env,
      CAMERA_URLS: JSON.stringify(this.config.cameraUrls),
      CAMERA_ID: String(this.cameraId),
      MODEL_PATH: resolve(REPO_ROOT, this.config.modelPath),
      NUM_POSES: String(this.config.numPoses),
      MIN_DETECTION: String(this.config.minDetection),
      MIN_PRESENCE: String(this.config.minPresence),
      MIN_TRACKING: String(this.config.minTracking),
      ...this.workerEnv(),
    };
    const child = spawn(pythonBin(), [toolPath("stream_worker.py")], {
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child = child;
    child.stdout.on("data", (chunk: Buffer) => this.onStdout(chunk));
    child.stderr.on("data", (chunk: Buffer) => this.onStderr(chunk));
    child.on("exit", (code) => {
      this.child = null;
      this.modelStatus = "unloaded";
      this.metrics.status = this.expectedStop ? "stopped" : "error";
      if (!this.expectedStop && code !== 0) {
        this.metrics.error = `Python worker exited with code ${code}`;
      }
    });
  }

  stop(): void {
    this.expectedStop = true;
    if (!this.child) return;
    this.send({ stop: true });
    const child = this.child;
    setTimeout(() => {
      if (child.exitCode === null) child.kill("SIGKILL");
    }, 1500).unref();
    this.metrics.status = "stopped";
  }

  switchCamera(cameraId: number): void {
    if (!(cameraId in this.config.cameraUrls)) return;
    this.cameraId = cameraId;
    if (this.isRunning()) this.send({ camera_id: cameraId });
  }

  applySettings(): void {
    this.send(this.settingsMessage());
  }

  getStatus(): LiveStatus {
    const status = this.metrics.status ?? (this.isRunning() ? "starting" : "stopped");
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
      error: this.metrics.error ?? null,
    };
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
  private settingsMessage(): Record<string, unknown> {
    const s = this.config.settings;
    return {
      analysis_fps: s.analysisFps,
      process_width: s.processWidth,
      process_height: s.processHeight,
      jpeg_quality: s.streamJpegQuality,
      pose_overlay: s.poseOverlay,
      show_points: s.showPoints,
    };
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
    this.stdoutBuf = Buffer.concat([this.stdoutBuf, chunk]);
    while (this.stdoutBuf.length >= FRAME_HEADER) {
      const size = this.stdoutBuf.readUInt32BE(0);
      if (this.stdoutBuf.length < FRAME_HEADER + size) break;
      const jpeg = this.stdoutBuf.subarray(FRAME_HEADER, FRAME_HEADER + size);
      this.stdoutBuf = this.stdoutBuf.subarray(FRAME_HEADER + size);
      this.latest = Buffer.from(jpeg);
      this.seq += 1;
    }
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
