/** Обработчики заданий: офлайн-анализ поз и baseline-обучение (Python tools). */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import type { BlobStore } from "./blob.js";
import type { Config } from "./config.js";
import { newId, nowIso, type Db, type Row } from "./db.js";
import type { JobHandler, Progress } from "./jobs.js";
import { analyzeDialogue, type DialogueSegment } from "./dialogue.js";
import { renderTimeline, type TimelineSegment } from "./timeline.js";
import { pythonBin, REPO_ROOT, toolPath } from "./python.js";

function runPythonJson(
  script: string,
  args: string[],
  onLine?: (obj: Record<string, unknown>) => void,
): Promise<Record<string, unknown>> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(pythonBin(), [toolPath(script), ...args], {
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    let last: Record<string, unknown> | null = null;
    child.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString("utf8");
      let idx = out.indexOf("\n");
      while (idx >= 0) {
        const line = out.slice(0, idx).trim();
        out = out.slice(idx + 1);
        if (line.startsWith("{")) {
          try {
            const obj = JSON.parse(line) as Record<string, unknown>;
            last = obj;
            onLine?.(obj);
          } catch {
            /* не JSON — пропускаем */
          }
        }
        idx = out.indexOf("\n");
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      err += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code !== 0) {
        reject(new Error(err.trim() || `Python tool ${script} exited with ${code}`));
        return;
      }
      if (!last) {
        reject(new Error(`Python tool ${script} не вернул результат`));
        return;
      }
      resolvePromise(last);
    });
  });
}

function loadPoseWindow(path: string, startMs: number, endMs: number): number[][] {
  let content: string;
  try {
    content = readFileSync(path, "utf8");
  } catch {
    return [];
  }
  const vectors: number[][] = [];
  for (const line of content.split("\n")) {
    if (!line.trim()) continue;
    let rec: Record<string, unknown>;
    try {
      rec = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    const t = Number(rec.t_ms ?? 0);
    if (t < startMs || t > endMs) continue;
    const poses = (rec.poses as unknown[][]) ?? [];
    if (!Array.isArray(poses) || poses.length === 0) continue;
    const flat: number[] = [];
    for (const point of poses[0].slice(0, 33)) {
      const p = point as Record<string, number>;
      flat.push(Number(p.x ?? 0), Number(p.y ?? 0), Number(p.z ?? 0));
    }
    while (flat.length < 99) flat.push(0);
    vectors.push(flat.slice(0, 99));
  }
  return vectors;
}

function meanVector(vectors: number[][]): number[] | null {
  if (vectors.length === 0) return null;
  const size = vectors[0].length;
  const acc = new Array<number>(size).fill(0);
  for (const v of vectors) {
    for (let i = 0; i < size; i += 1) acc[i] += v[i] ?? 0;
  }
  return acc.map((x) => x / vectors.length);
}

export function makeHandlers(
  config: Config,
  db: Db,
  blob: BlobStore,
): Record<string, JobHandler> {
  const analyze: JobHandler = async (payload, progress: Progress) => {
    const videoId = payload.video_id as string;
    const video = db.getVideo(videoId);
    if (!video) throw new Error("Видео не найдено");
    const upscale = config.settings;
    const result = await runPythonJson(
      "analyze_video.py",
      [
        "--input",
        blob.path(video.path_key as string),
        "--output",
        blob.path(`poses/${videoId}.jsonl`),
        "--fps",
        String(upscale.analysisFps),
        "--width",
        String(upscale.processWidth),
        "--height",
        String(upscale.processHeight),
      ],
      (obj) => {
        if (typeof obj.progress === "number") {
          progress(obj.progress, typeof obj.message === "string" ? obj.message : undefined);
        }
      },
    );
    db.updateVideo(videoId, { status: "analyzed", error: null });
    return (result.result as Row) ?? result;
  };

  const train: JobHandler = async (payload) => {
    const expId = payload.experiment_id as string;
    const exp = db.getExperiment(expId);
    if (!exp) throw new Error("Эксперимент не найден");
    db.updateExperiment(expId, { status: "running", started_at: nowIso() });

    const items = db.listDatasetItems(exp.dataset_id as string);
    const build = (split: string) => {
      const X: number[][] = [];
      const y: string[] = [];
      for (const item of items) {
        if (item.split !== split) continue;
        const ann = db.getAnnotation(item.annotation_id as string);
        if (!ann) continue;
        const video = db.getVideo(ann.video_id as string);
        if (!video) continue;
        const vectors = loadPoseWindow(
          blob.path(`poses/${video.id}.jsonl`),
          Number(ann.start_ms),
          Number(ann.end_ms),
        );
        const mean = meanVector(vectors);
        if (!mean) continue;
        const cls = db.one<{ key: string }>(
          "SELECT key FROM action_classes WHERE id=?",
          ann.class_id,
        );
        X.push(mean);
        y.push(cls?.key ?? (ann.class_id as string));
      }
      return { X, y };
    };

    const trainSet = build("train");
    const valSet = build("val");
    const payloadKey = `exports/train_${expId}.json`;
    blob.putBytes(
      payloadKey,
      Buffer.from(
        JSON.stringify({
          X_train: trainSet.X,
          y_train: trainSet.y,
          X_val: valSet.X,
          y_val: valSet.y,
        }),
        "utf8",
      ),
    );

    const result = await runPythonJson("train_baseline.py", [
      "--payload",
      blob.path(payloadKey),
    ]);
    const metrics = (result.result as Row) ?? {};
    const modelBlob = metrics.model_blob as Row | undefined;
    delete metrics.model_blob;

    let resultModelId: string | null = null;
    if (metrics.ok && modelBlob) {
      resultModelId = newId("mdl_");
      const key = `models/${resultModelId}.json`;
      blob.putBytes(key, Buffer.from(JSON.stringify(modelBlob), "utf8"));
      db.upsertModel({
        id: resultModelId,
        name: `Action Baseline ${resultModelId.slice(-6)}`,
        version: "0.1.0",
        task: "action_recognition",
        format: "json_sklearn_coef",
        status: "available",
        path_key: key,
        metrics_json: JSON.stringify(metrics),
      });
    }

    db.updateExperiment(expId, {
      status: metrics.ok ? "done" : "error",
      finished_at: nowIso(),
      metrics_json: JSON.stringify(metrics),
      result_model_id: resultModelId,
    });
    return {
      metrics,
      stats_train: { samples: trainSet.X.length },
      stats_val: { samples: valSet.X.length },
      result_model_id: resultModelId,
    };
  };

  const transcribe: JobHandler = async (payload) => {
    const sessionId = String(payload.session_id ?? "");
    const session = db.getAudioSession(sessionId);
    if (!session) throw new Error("Аудиосессия не найдена");
    if (!session.wav_key) throw new Error("У сессии нет WAV");
    const result = await runPythonJson("transcribe.py", [
      "--input",
      blob.path(String(session.wav_key)),
      "--model",
      process.env.WHISPER_MODEL ?? "small",
      "--language",
      "ru",
    ]);
    const data = (result.result ?? {}) as {
      ok?: boolean;
      error?: string;
      text?: string;
      language?: string;
      model?: string;
      segments?: DialogueSegment[];
    };
    if (!data.ok || !data.text) throw new Error(data.error || "ASR не вернул текст");
    const transcript = db.insertTranscript({
      session_id: sessionId,
      model: data.model ?? null,
      language: data.language ?? "ru",
      text: data.text,
      segments: data.segments ?? [],
    });
    const analysis = analyzeDialogue(data.segments ?? []);
    const dialogue = db.insertDialogueAnalysis({
      session_id: sessionId,
      summary: analysis.summary,
      metrics: analysis.metrics,
      evidence: analysis.evidence,
    });
    return { transcript, dialogue, segments: data.segments?.length ?? 0 };
  };

  const materializeAction: JobHandler = async (payload) => {
    const action = db.getLiveAction(String(payload.action_id ?? ""));
    if (!action) throw new Error("Live-действие не найдено");
    const dataset = db.getDataset(String(payload.dataset_id ?? ""));
    if (!dataset) throw new Error("Датасет не найден");
    const capture = db.getCapture(String(payload.capture_id ?? action.materialized_capture_id ?? ""));
    if (!capture || !capture.mp4_key) throw new Error("Capture действия не найден");
    try {
      const videoId = String(action.materialized_video_id ?? newId("vid_live_"));
      const existing = db.getVideo(videoId);
      if (!existing) {
        const durationMs = Number(capture.t1_ms ?? 0) - Number(capture.t0_ms ?? 0);
        db.insertVideo({
          id: videoId,
          source_id: action.camera_id,
          camera_id: action.camera_id,
          filename: `live_action_${action.id}.mp4`,
          path_key: capture.mp4_key,
          duration_ms: Math.max(1, durationMs),
          width: capture.width ?? config.settings.processWidth,
          height: capture.height ?? config.settings.processHeight,
          fps: capture.fps ?? 10,
          imported_at: nowIso(),
          status: "imported",
        });
        db.run("UPDATE videos SET synthetic=1 WHERE id=?", videoId);
      }
      const posesKey = `poses/${videoId}.jsonl`;
      const posesPath = blob.path(posesKey);
      mkdirSync(dirname(posesPath), { recursive: true });
      await runPythonJson("analyze_video.py", [
        "--input",
        blob.path(String(capture.mp4_key)),
        "--output",
        posesPath,
        "--fps",
        String(config.settings.analysisFps),
        "--width",
        String(config.settings.processWidth),
        "--height",
        String(config.settings.processHeight),
      ]);
      db.updateVideo(videoId, { status: "analyzed", error: null });
      const annotationId = String(action.annotation_id ?? `ann_live_${action.id}`);
      if (!db.getAnnotation(annotationId)) {
        db.insertAnnotation({
          id: annotationId,
          video_id: videoId,
          camera_id: action.camera_id,
          class_id: action.action_class_id,
          start_ms: 0,
          end_ms: Math.max(1, Number(capture.t1_ms ?? 0) - Number(capture.t0_ms ?? 0)),
          source: "live",
          confidence: 1,
          annotator: "live",
          status: "confirmed",
        });
      }
      db.addDatasetItem(String(dataset.id), annotationId, String(payload.split ?? "train"));
      db.updateLiveAction(String(action.id), {
        materialized_video_id: videoId,
        materialized_capture_id: String(capture.id),
        materialize_status: "done",
      });
      return { annotation_id: annotationId, video_id: videoId, pose_key: posesKey };
    } catch (error) {
      db.updateLiveAction(String(action.id), {
        materialize_status: "error",
        note: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  };

  const render: JobHandler = async (payload) => {
    const renderId = String(payload.render_id ?? "");
    const row = db.getRender(renderId);
    if (!row) throw new Error("Рендер не найден");
    const project = db.getProject(String(row.project_id));
    if (!project) throw new Error("Проект не найден");
    try {
      const items = db.listTimelineItems(String(project.id));
      const segments: TimelineSegment[] = [];
      for (const item of items) {
        const track = db.one<Row>("SELECT * FROM timeline_tracks WHERE id=?", item.track_id);
        if (!track || String(track.kind) !== "video") continue;
        const kind = String(item.source_kind);
        let pathKey: string | null = null;
        let sourceDuration: number | null = null;
        if (kind === "video") {
          const video = db.getVideo(String(item.source_id));
          pathKey = (video?.path_key as string | null) ?? null;
          sourceDuration = video?.duration_ms == null ? null : Number(video.duration_ms);
        }
        if (kind === "clip") {
          const clip = db.getClip(String(item.source_id));
          pathKey = (clip?.path_key as string | null) ?? null;
          sourceDuration = clip ? Number(clip.end_ms) - Number(clip.start_ms) : null;
        }
        if (kind === "capture") {
          const capture = db.getCapture(String(item.source_id));
          pathKey = (capture?.mp4_key as string | null) ?? null;
          sourceDuration = capture && capture.t1_ms != null
            ? Number(capture.t1_ms) - Number(capture.t0_ms)
            : null;
        }
        if (!pathKey) throw new Error(`Источник ${kind}:${item.source_id} не найден`);
        const inMs = Number(item.in_ms ?? 0);
        const outMs = item.out_ms == null ? sourceDuration : Number(item.out_ms);
        if (outMs != null && outMs <= inMs) {
          throw new Error(`Некорректный диапазон ${kind}:${item.source_id}: ${inMs}..${outMs}`);
        }
        segments.push({
          path: blob.path(pathKey),
          in_ms: inMs,
          out_ms: outMs,
          source_kind: kind,
          source_id: String(item.source_id),
        });
      }
      const settings = JSON.parse(String(project.settings_json ?? "{}")) as { audio_session_id?: string };
      const audioSession = settings.audio_session_id
        ? db.getAudioSession(settings.audio_session_id)
        : null;
      const outputKey = `renders/${renderId}.mp4`;
      const result = await renderTimeline(
        segments,
        blob.path(outputKey),
        audioSession?.wav_key ? blob.path(String(audioSession.wav_key)) : null,
      );
      db.updateRender(renderId, {
        status: "done",
        path_key: outputKey,
        sha256: result.sha256,
        duration_ms: result.duration_ms,
        manifest_json: JSON.stringify(result.manifest),
        finished_at: nowIso(),
      });
      return { ...result, path_key: outputKey };
    } catch (err) {
      db.updateRender(renderId, {
        status: "error",
        error: err instanceof Error ? err.message : String(err),
        finished_at: nowIso(),
      });
      throw err;
    }
  };

  return { analyze_video: analyze, train_baseline: train, transcribe_audio: transcribe, render_timeline: render, materialize_live_action: materializeAction };
}

export const repoRoot = REPO_ROOT;
export const modelPathAbs = resolve(REPO_ROOT, "models");
