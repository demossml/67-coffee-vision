/** Вырезание клипов и ключевых кадров через ffmpeg (локально). */
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface ClipRange {
  startMs: number;
  endMs: number;
}

/** Быстрый cut по ключевым кадрам: без перекодирования, границы приблизительные. */
export async function extractClip(
  sourcePath: string,
  targetPath: string,
  range: ClipRange,
): Promise<void> {
  const start = Math.max(0, Math.round(range.startMs));
  const duration = Math.max(0.2, (Math.round(range.endMs) - start) / 1000);
  await execFileAsync(
    "ffmpeg",
    [
      "-y",
      "-ss",
      (start / 1000).toFixed(3),
      "-i",
      sourcePath,
      "-t",
      duration.toFixed(3),
      "-c",
      "copy",
      "-avoid_negative_ts",
      "make_zero",
      targetPath,
    ],
    { timeout: 60_000 },
  );
}

export async function extractKeyframe(
  sourcePath: string,
  targetPath: string,
  atMs: number,
): Promise<void> {
  await execFileAsync(
    "ffmpeg",
    [
      "-y",
      "-ss",
      (Math.max(0, atMs) / 1000).toFixed(3),
      "-i",
      sourcePath,
      "-frames:v",
      "1",
      "-q:v",
      "3",
      targetPath,
    ],
    { timeout: 30_000 },
  );
}

export function clipRange(
  startMs: number | null | undefined,
  durationMs: number | null | undefined,
  videoDurationMs: number | null | undefined,
): ClipRange {
  const start = Math.max(0, Number(startMs ?? 0));
  const rawEnd = start + Math.max(1000, Number(durationMs ?? 5000));
  const end = videoDurationMs && videoDurationMs > 0 ? Math.min(rawEnd, videoDurationMs) : rawEnd;
  return { startMs: start, endMs: Math.max(start + 200, end) };
}
