import { zValidator } from "@hono/zod-validator";
/** Zod-схемы API v1: единая валидация запросов. */
import { z } from "zod";

const statusEnum = z.enum(["detected", "uncertain", "confirmed", "rejected"]);

export const SettingsPatchSchema = z
  .object({
    analysis_fps: z.number().min(1).max(15).optional(),
    stream_jpeg_quality: z.number().int().min(40).max(95).optional(),
    process_width: z.number().int().min(320).max(1280).optional(),
    process_height: z.number().int().min(180).max(720).optional(),
    stream_max_fps: z.number().min(1).max(30).optional(),
    retention_video_days: z.number().int().min(0).max(3650).optional(),
    retention_clip_days: z.number().int().min(0).max(3650).optional(),
    num_poses: z.number().int().min(1).max(4).optional(),
    min_detection: z.number().min(0.1).max(0.9).optional(),
    min_presence: z.number().min(0.1).max(0.9).optional(),
    min_tracking: z.number().min(0.1).max(0.9).optional(),
    num_hands: z.number().int().min(1).max(4).optional(),
    hand_min_detection: z.number().min(0.1).max(0.9).optional(),
    hand_min_presence: z.number().min(0.1).max(0.9).optional(),
    hand_min_tracking: z.number().min(0.1).max(0.9).optional(),
    delegate: z.enum(["CPU", "GPU"]).optional(),
    event_dwell_ms: z.number().int().min(1000).max(600000).optional(),
    event_debounce_ms: z.number().int().min(0).max(60000).optional(),
    hysteresis_in: z.number().int().min(1).max(10).optional(),
    hysteresis_out: z.number().int().min(1).max(20).optional(),
    event_cooldown_ms: z.number().int().min(0).max(600000).optional(),
    event_merge_gap_ms: z.number().int().min(0).max(600000).optional(),
    pose_overlay: z.boolean().optional(),
    show_points: z.boolean().optional(),
  })
  .strict();

export const AnnotationCreateSchema = z
  .object({
    video_id: z.string().min(1),
    class_id: z.string().min(1),
    start_ms: z.number().int().nonnegative(),
    end_ms: z.number().int().positive(),
    track_id: z.string().nullable().optional(),
    camera_id: z.number().int().nullable().optional(),
    source: z.string().max(32).optional(),
    confidence: z.number().min(0).max(1).nullable().optional(),
    annotator: z.string().max(120).nullable().optional(),
    status: z.string().max(32).optional(),
  })
  .strict()
  .refine((d) => d.end_ms > d.start_ms, {
    message: "end_ms должен быть больше start_ms",
  });

export const AnnotationPatchSchema = z
  .object({
    class_id: z.string().min(1).optional(),
    start_ms: z.number().int().nonnegative().optional(),
    end_ms: z.number().int().positive().optional(),
    track_id: z.string().nullable().optional(),
    status: z.string().max(32).optional(),
    annotator: z.string().max(120).nullable().optional(),
    confidence: z.number().min(0).max(1).nullable().optional(),
  })
  .strict();

export const DatasetCreateSchema = z
  .object({
    name: z.string().min(1).max(200),
    task: z.string().max(64).optional(),
    annotation_ids: z.array(z.string()).optional(),
    val_ratio: z.number().min(0).max(0.9).optional(),
  })
  .strict();

export const ExperimentCreateSchema = z
  .object({
    dataset_id: z.string().min(1),
    algorithm: z.string().max(64).optional(),
    base_model_id: z.string().max(64).optional(),
  })
  .strict();

export const ZoneSchema = z
  .object({
    id: z.string().optional(),
    camera_id: z.number().int(),
    name: z.string().min(1).max(120),
    purpose: z.string().max(120).nullable().optional(),
    polygon: z.array(z.tuple([z.number(), z.number()])).min(3),
  })
  .strict();

export const EventStatusSchema = z
  .object({ status: statusEnum, note: z.string().max(500).optional() })
  .strict();

export const EventBatchSchema = z
  .object({ ids: z.array(z.string().min(1)).min(1).max(200), status: statusEnum, note: z.string().max(500).optional() })
  .strict();

export const AssistantQuerySchema = z
  .object({ question: z.string().trim().min(1).max(500) })
  .strict();

export const ModelRegisterSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    task: z.string().min(1),
    version: z.string().optional(),
    format: z.string().optional(),
    path_key: z.string().nullable().optional(),
    vendor: z.string().nullable().optional(),
  })
  .strict();

/** Валидатор JSON-тела с единым форматом ошибки {error:{code,message}}. */
export function jsonBody<T extends z.ZodType>(schema: T) {
  return zValidator("json", schema, (result, c) => {
    if (!result.success) {
      const message = result.error.issues
        .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
        .join("; ");
      return c.json({ error: { code: "validation", message } }, 400);
    }
  });
}

export const SourceCreateSchema = z
  .object({
    id: z.number().int().positive().optional(),
    name: z.string().min(1).max(120),
    url_ref: z.string().regex(/^[A-Z][A-Z0-9_]*$/, "url_ref должен быть именем env-переменной"),
    kind: z.string().max(32).optional(),
  })
  .strict();

export const SourceUpdateSchema = z
  .object({
    name: z.string().min(1).max(120).optional(),
    enabled: z.boolean().optional(),
  })
  .strict();

export const ReconcilePatchSchema = z
  .object({
    status: z.enum(["confirmed", "rejected"]),
    event_id: z.string().min(1).optional(),
  })
  .strict();

export const ShiftCreateSchema = z
  .object({
    started_at: z.string().datetime().optional(),
    note: z.string().max(300).optional(),
  })
  .strict();

export const ShiftPatchSchema = z
  .object({
    ended_at: z.string().datetime().optional(),
    note: z.string().max(300).optional(),
  })
  .strict();

export const MarkerCreateSchema = z
  .object({
    ts_ms: z.number().int().nonnegative().optional(),
    end_ts_ms: z.number().int().nonnegative().optional(),
    fid: z.number().int().nonnegative().optional(),
    kind: z.enum(["point", "range", "issue", "good", "bad"]),
    class_id: z.string().max(64).optional(),
    track_id: z.string().max(64).optional(),
    note: z.string().max(500).optional(),
  })
  .strict();

export const CaptureCreateSchema = z
  .object({ seconds: z.number().min(1).max(120).optional() })
  .strict();
