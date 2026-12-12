/** Аудиоворкер: микрофон → VAD → WAV по триггеру зоны/кнопки. */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";

import type { Config } from "./config.js";
import { pythonBin, REPO_ROOT, toolPath } from "./python.js";

export interface AudioStarted {
  session_id: string;
  source_id: string;
  camera_id?: number | null;
  zone_id?: string | null;
  t0_wall_ms: number;
}

export interface AudioClosed {
  session_id: string;
  source_id: string;
  wav_key: string;
  duration_ms: number;
  bytes: number;
  t1_wall_ms: number;
}

export interface AudioDeps {
  onStarted?: (event: AudioStarted) => void;
  onClosed?: (event: AudioClosed) => void;
  onInterrupted?: (event: { session_id: string; source_id: string; t1_wall_ms: number }) => void;
}

export interface AudioStatus {
  enabled: boolean;
  running: boolean;
  active_session_id: string | null;
  error: string | null;
}

export class AudioBridge {
  readonly enabled: boolean;
  private child: ChildProcessWithoutNullStreams | null = null;
  private activeSessionId: string | null = null;
  private error: string | null = null;
  private stdoutBuf = "";
  private stderrBuf = "";
  private readonly sourceId = process.env.AUDIO_SOURCE_ID ?? "1";

  constructor(
    private readonly config: Config,
    private readonly deps: AudioDeps = {},
  ) {
    this.enabled = ["1", "true", "yes", "on"].includes(
      String(process.env.AUDIO_ENABLED ?? "0").toLowerCase(),
    );
  }

  start(): void {
    if (!this.enabled || this.child) return;
    const env = {
      ...process.env,
      AUDIO_DIR: resolve(REPO_ROOT, "data", "audio"),
      AUDIO_SOURCE_ID: this.sourceId,
      AUDIO_DEVICE: process.env.AUDIO_DEVICE ?? "",
      AUDIO_PRE_ROLL_MS: process.env.AUDIO_PRE_ROLL_MS ?? "20000",
      AUDIO_SILENCE_MS: process.env.AUDIO_SILENCE_MS ?? "4000",
      AUDIO_MIN_MS: process.env.AUDIO_MIN_MS ?? "1200",
      PYTHON_BIN: pythonBin(),
    };
    const child = spawn(pythonBin(), [toolPath("audio_worker.py")], {
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child = child;
    child.stdout.on("data", (chunk: Buffer) => this.onStdout(chunk));
    child.stderr.on("data", (chunk: Buffer) => this.onStderr(chunk));
    child.on("exit", (code) => {
      this.child = null;
      this.interruptActive();
      if (code !== 0 && code !== null) this.error = `audio worker exited with ${code}`;
    });
  }

  trigger(cameraId: number, zoneId?: string | null): string | null {
    if (!this.enabled) return null;
    if (!this.child) this.start();
    if (!this.child) return null;
    if (this.activeSessionId) return this.activeSessionId;
    const sessionId = `aud_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
    this.activeSessionId = sessionId;
    this.send({
      audio_start: true,
      session_id: sessionId,
      camera_id: cameraId,
      zone_id: zoneId ?? null,
    });
    return sessionId;
  }

  stopSession(): void {
    this.send({ audio_stop: true });
  }

  stop(): void {
    this.interruptActive();
    if (!this.child) return;
    this.send({ stop: true });
    const child = this.child;
    this.child = null;
    setTimeout(() => {
      if (!child.killed) child.kill("SIGTERM");
    }, 300).unref();
  }

  status(): AudioStatus {
    return {
      enabled: this.enabled,
      running: Boolean(this.child),
      active_session_id: this.activeSessionId,
      error: this.error,
    };
  }

  private interruptActive(): void {
    if (!this.activeSessionId) return;
    const sessionId = this.activeSessionId;
    this.activeSessionId = null;
    this.deps.onInterrupted?.({
      session_id: sessionId,
      source_id: this.sourceId,
      t1_wall_ms: Date.now(),
    });
  }

  private send(message: Record<string, unknown>): void {
    if (!this.child || this.child.exitCode !== null) return;
    try {
      this.child.stdin.write(JSON.stringify(message) + "\n");
    } catch {
      /* поток закрыт */
    }
  }

  private onStdout(chunk: Buffer): void {
    this.stdoutBuf += chunk.toString("utf8");
    let index = this.stdoutBuf.indexOf("\n");
    while (index >= 0) {
      this.consume(this.stdoutBuf.slice(0, index));
      this.stdoutBuf = this.stdoutBuf.slice(index + 1);
      index = this.stdoutBuf.indexOf("\n");
    }
  }

  private onStderr(chunk: Buffer): void {
    this.stderrBuf += chunk.toString("utf8");
    let index = this.stderrBuf.indexOf("\n");
    while (index >= 0) {
      const line = this.stderrBuf.slice(0, index);
      this.stderrBuf = this.stderrBuf.slice(index + 1);
      if (line.startsWith("#META#")) {
        try {
          const meta = JSON.parse(line.slice(6)) as { audio_error?: string };
          if (meta.audio_error) this.error = meta.audio_error;
        } catch {
          /* ignore */
        }
      }
      index = this.stderrBuf.indexOf("\n");
    }
  }

  private consume(line: string): void {
    if (!line.startsWith("#AUDIO#")) return;
    try {
      const event = JSON.parse(line.slice(7)) as {
        event: string;
        session_id: string;
        source_id: string;
        camera_id?: number | null;
        zone_id?: string | null;
        wav_key?: string;
        duration_ms?: number;
        bytes?: number;
      };
      if (event.event === "session_started") {
        this.activeSessionId = event.session_id;
        this.deps.onStarted?.({
          session_id: event.session_id,
          source_id: event.source_id,
          camera_id: event.camera_id ?? null,
          zone_id: event.zone_id ?? null,
          t0_wall_ms: Date.now(),
        });
      }
      if (event.event === "session_closed") {
        this.activeSessionId = null;
        if (event.wav_key) {
          this.deps.onClosed?.({
            session_id: event.session_id,
            source_id: event.source_id,
            wav_key: event.wav_key,
            duration_ms: Number(event.duration_ms ?? 0),
            bytes: Number(event.bytes ?? 0),
            t1_wall_ms: Date.now(),
          });
        }
      }
    } catch {
      /* ignore malformed line */
    }
  }
}
