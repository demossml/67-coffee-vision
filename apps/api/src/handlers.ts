/** Обработчики заданий: офлайн-анализ поз и baseline-обучение (Python tools). */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { BlobStore } from "./blob.js";
import type { Config } from "./config.js";
import { newId, nowIso, type Db, type Row } from "./db.js";
import type { JobHandler, Progress } from "./jobs.js";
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

  return { analyze_video: analyze, train_baseline: train };
}

export const repoRoot = REPO_ROOT;
export const modelPathAbs = resolve(REPO_ROOT, "models");
