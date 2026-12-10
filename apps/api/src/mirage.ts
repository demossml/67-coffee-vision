/** Cactus Mirage — локальный VLM (сцена, объекты, OCR) поверх кадра Live. */
import { execFile } from "node:child_process";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

import type { Config } from "./config.js";
import { newId, type Db, type Row } from "./db.js";
import { REPO_ROOT, pythonBin, toolPath } from "./python.js";

const execFileAsync = promisify(execFile);
const TMP_DIR = join(REPO_ROOT, "data", "tmp");

export interface MirageOptions {
  sections?: string[];
  fields?: string[];
  maxObjects?: number;
  maxTextLines?: number;
  language?: string;
}

export interface MirageOutcome {
  id: string;
  camera_id: number;
  fid: number | null;
  ts_ms: number;
  inference_ms: number | null;
  init_ms: number | null;
  sections: string[];
  result: unknown;
}

interface MirageToolResponse {
  ok: boolean;
  error?: string;
  init_ms?: number;
  inference_ms?: number;
  result?: unknown;
}

/**
 * Один экземпляр на процесс: Mirage запускается отдельным Python-процессом,
 * вызовы сериализуются, чтобы не поднимать несколько копий модели сразу.
 */
export class MirageService {
  private queue: Promise<unknown> = Promise.resolve();
  private statusCache: { at: number; value: Record<string, unknown> } | null = null;
  readonly enabled: boolean;

  constructor(private readonly db: Db, private readonly config: Config) {
    this.enabled = !["0", "false", "no", "off"].includes(
      String(process.env.MIRAGE_ENABLED ?? "1").toLowerCase(),
    );
  }

  latest(cameraId?: number, limit = 20): Row[] {
    return this.db.listMirage(cameraId, limit);
  }

  /** Статус установки/кэша модели (кэшируется на минуту). */
  async status(): Promise<Record<string, unknown>> {
    if (this.statusCache && Date.now() - this.statusCache.at < 60_000) {
      return this.statusCache.value;
    }
    let base: Record<string, unknown>;
    try {
      const { stdout } = await execFileAsync(pythonBin(), [toolPath("mirage_status.py")], {
        timeout: 15_000,
        env: process.env,
      });
      base = parseToolOutput(stdout) as unknown as Record<string, unknown>;
    } catch (err) {
      base = { ok: false, installed: false, error: (err as Error).message };
    }
    const last = this.db.listMirage(undefined, 1)[0];
    const total = this.db.one<{ c: number }>("SELECT COUNT(*) AS c FROM mirage_observations")?.c ?? 0;
    const value = {
      ...base,
      enabled: this.enabled,
      observations: total,
      last_at: last?.ts_ms ?? null,
      last_inference_ms: last?.inference_ms ?? null,
    };
    this.statusCache = { at: Date.now(), value };
    return value;
  }

  describe(cameraId: number, jpeg: Buffer, opts: MirageOptions = {}, fid: number | null = null): Promise<MirageOutcome> {
    if (!this.enabled) {
      return Promise.reject(new Error("Mirage отключён: MIRAGE_ENABLED=0"));
    }
    if (jpeg.length === 0) {
      return Promise.reject(new Error("Нет кадра для анализа"));
    }
    return this.enqueue(() => this.run(cameraId, jpeg, opts, fid));
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async run(
    cameraId: number,
    jpeg: Buffer,
    opts: MirageOptions,
    fid: number | null,
  ): Promise<MirageOutcome> {
    mkdirSync(TMP_DIR, { recursive: true });
    const imagePath = join(TMP_DIR, `mirage-${newId("f_")}.jpg`);
    writeFileSync(imagePath, jpeg);
    const sections = opts.sections?.length ? opts.sections : ["scene", "objects"];
    const args = [
      toolPath("mirage_describe.py"),
      "--image", imagePath,
      "--sections", sections.join(","),
    ];
    if (opts.fields?.length) args.push("--fields", opts.fields.join(","));
    if (opts.maxObjects && opts.maxObjects > 0) args.push("--max-objects", String(opts.maxObjects));
    if (opts.maxTextLines && opts.maxTextLines > 0) args.push("--max-text-lines", String(opts.maxTextLines));
    if (opts.language) args.push("--language", opts.language);

    try {
      const { stdout } = await execFileAsync(pythonBin(), args, {
        timeout: 180_000,
        maxBuffer: 32 * 1024 * 1024,
        env: process.env,
      });
      const parsed = parseToolOutput(stdout);
      if (!parsed.ok) throw new Error(parsed.error ?? "Mirage вернул ошибку");
      const tsMs = Date.now();
      const row = this.db.insertMirage({
        camera_id: cameraId,
        fid,
        ts_ms: tsMs,
        inference_ms: parsed.inference_ms ?? null,
        init_ms: parsed.init_ms ?? null,
        sections: sections.join(","),
        result: parsed.result ?? null,
      });
      return {
        id: String(row.id),
        camera_id: cameraId,
        fid,
        ts_ms: tsMs,
        inference_ms: parsed.inference_ms ?? null,
        init_ms: parsed.init_ms ?? null,
        sections,
        result: parsed.result ?? null,
      };
    } finally {
      try {
        unlinkSync(imagePath);
      } catch {
        /* временный файл уже удалён */
      }
    }
  }
}

export function parseToolOutput(stdout: string): MirageToolResponse {
  const lines = stdout.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("{"));
  const last = lines.at(-1);
  if (!last) return { ok: false, error: "Пустой ответ Mirage" };
  try {
    return JSON.parse(last) as MirageToolResponse;
  } catch (err) {
    return { ok: false, error: `Некорректный JSON Mirage: ${(err as Error).message}` };
  }
}
