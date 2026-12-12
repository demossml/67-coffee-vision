/** Сборка capture из ring-кадров с SHA/манифестом; общая для API и job. */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname } from "node:path";

import type { BlobStore } from "./blob.js";
import type { Db, Row } from "./db.js";
import { newId } from "./db.js";
import { encodeJpegFrames } from "./captures.js";
import type { RingFrame } from "./ringbuffer.js";

export async function createCaptureFromFrames(
  db: Db,
  blob: BlobStore,
  cameraId: number,
  frames: RingFrame[],
  requested: Record<string, unknown> = {},
  annotationIds: string[] = [],
): Promise<Row> {
  if (frames.length < 2) throw new Error("Нужно минимум 2 кадра");
  const captureId = newId("cap_");
  const key = `live/captures/${captureId}.mp4`;
  const metaKey = `live/captures/${captureId}.meta.json`;
  const target = blob.path(key);
  mkdirSync(dirname(target), { recursive: true });
  const durationMs = Math.max(1, frames[frames.length - 1].wall_ms - frames[0].wall_ms);
  const fps = Math.max(1, Math.min(30, Math.round(frames.length / (durationMs / 1000))));
  await encodeJpegFrames(frames.map((frame) => frame.jpeg), target, fps);
  const sha256 = createHash("sha256").update(readFileSync(target)).digest("hex");
  const manifest = {
    capture_id: captureId,
    camera_id: cameraId,
    fps,
    sha256,
    frames: frames.length,
    t0_ms: frames[0].wall_ms,
    t1_ms: frames[frames.length - 1].wall_ms,
    requested,
  };
  blob.putBytes(
    metaKey,
    Buffer.from(
      JSON.stringify({
        capture_id: captureId,
        camera_id: cameraId,
        fps,
        frames: frames.map((frame) => ({ fid: frame.fid, ts_ms: frame.ts_ms, wall_ms: frame.wall_ms, meta: frame.meta })),
      }),
    ),
  );
  const capture = db.insertCapture({
    id: captureId,
    camera_id: cameraId,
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
  for (const annotationId of annotationIds) {
    db.run("UPDATE live_object_annotations SET capture_id=? WHERE id=?", captureId, annotationId);
    db.run("UPDATE live_action_annotations SET capture_id=? WHERE id=?", captureId, annotationId);
  }
  return capture;
}
