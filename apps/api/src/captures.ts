/** Сборка live-клипа из кадров кольцевого буфера через ffmpeg image2pipe. */
import { spawn } from "node:child_process";

export function encodeJpegFrames(jpegs: Buffer[], targetPath: string, fps: number): Promise<void> {
  if (jpegs.length < 2) return Promise.reject(new Error("Нужно минимум 2 кадра"));
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(
      "ffmpeg",
      ["-y", "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", String(Math.max(1, Math.min(30, fps))),
       "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-crf", "28", targetPath],
      { stdio: ["pipe", "ignore", "pipe"] },
    );
    let stderr = "";
    const timer = setTimeout(() => {
      ffmpeg.kill("SIGKILL");
      reject(new Error("ffmpeg не успел собрать клип"));
    }, 30_000);
    ffmpeg.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-2000);
    });
    ffmpeg.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    ffmpeg.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(stderr || `ffmpeg exit ${code}`));
    });
    for (const jpeg of jpegs) ffmpeg.stdin.write(jpeg);
    ffmpeg.stdin.end();
  });
}
