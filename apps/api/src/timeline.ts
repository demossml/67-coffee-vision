/** Рендер таймлайна через ffmpeg: нормализация сегментов + concat + опциональное аудио. */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface TimelineSegment {
  path: string;
  in_ms: number;
  out_ms?: number | null;
  source_kind: string;
  source_id: string;
}

export interface RenderResult {
  sha256: string;
  duration_ms: number;
  manifest: Record<string, unknown>;
}

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 25;

export async function renderTimeline(
  segments: TimelineSegment[],
  outputPath: string,
  audioPath?: string | null,
): Promise<RenderResult> {
  if (segments.length === 0) throw new Error("В таймлайне нет видео-сегментов");
  const work = mkdtempSync(join(tmpdir(), "timeline-"));
  const files: string[] = [];
  let durationMs = 0;

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    const start = Math.max(0, Number(segment.in_ms) || 0) / 1000;
    const end = segment.out_ms == null ? null : Math.max(start + 0.2, Number(segment.out_ms) / 1000);
    const duration = end === null ? 5 : end - start;
    const target = join(work, `seg_${index}.mp4`);
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-ss",
        start.toFixed(3),
        "-i",
        segment.path,
        "-t",
        duration.toFixed(3),
        "-vf",
        `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2`,
        "-r",
        String(FPS),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "26",
        "-pix_fmt",
        "yuv420p",
        "-an",
        target,
      ],
      { timeout: 180_000 },
    );
    files.push(target);
    durationMs += Math.round(duration * 1000);
  }

  const listPath = join(work, "list.txt");
  writeFileSync(listPath, files.map((file) => `file '${file.replace(/'/g, "'\\''")}'`).join("\n"));
  const silent = join(work, "video.mp4");
  await execFileAsync(
    "ffmpeg",
    ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", silent],
    { timeout: 180_000 },
  );

  mkdirSync(dirname(outputPath), { recursive: true });
  if (audioPath) {
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-i",
        silent,
        "-i",
        audioPath,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-shortest",
        outputPath,
      ],
      { timeout: 180_000 },
    );
  } else {
    await execFileAsync("ffmpeg", ["-y", "-i", silent, "-c", "copy", outputPath], {
      timeout: 120_000,
    });
  }

  const bytes = readFileSync(outputPath);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    sha256,
    duration_ms: durationMs,
    manifest: {
      segments: segments.map((segment) => ({
        source_kind: segment.source_kind,
        source_id: segment.source_id,
        in_ms: segment.in_ms,
        out_ms: segment.out_ms ?? null,
      })),
      audio: audioPath ? "attached" : null,
      width: WIDTH,
      height: HEIGHT,
      fps: FPS,
      sha256,
      duration_ms: durationMs,
    },
  };
}
