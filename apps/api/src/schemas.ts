import { zValidator } from "@hono/zod-validator";
/** Zod-схемы API v1: единая валидация запросов. */
import { SETTING_RANGES } from "@edgevision/shared";
import { z } from "zod";

const R = SETTING_RANGES;
const num = (range: { min: number; max: number }) => z.number().min(range.min).max(range.max);
const int = (range: { min: number; max: number }) =>
  z.number().int().min(range.min).max(range.max);

const statusEnum = z.enum(["detected", "uncertain", "confirmed", "rejected"]);

export const SettingsPatchSchema = z
  .object({
    analysis_fps: num(R.analysis_fps).optional(),
    stream_jpeg_quality: int(R.stream_jpeg_quality).optional(),
    process_width: int(R.process_width).optional(),
    process_height: int(R.process_height).optional(),
    stream_max_fps: num(R.stream_max_fps).optional(),
    retention_video_days: int(R.retention_video_days).optional(),
    retention_clip_days: int(R.retention_clip_days).optional(),
    num_poses: int(R.pose_num_poses).optional(),
    min_detection: num(R.pose_min_detection).optional(),
    min_presence: num(R.pose_min_presence).optional(),
    min_tracking: num(R.pose_min_tracking).optional(),
    num_hands: int(R.hand_num_hands).optional(),
    hands_enabled: z.boolean().optional(),
    hand_overlay: z.boolean().optional(),
    objects_enabled: z.boolean().optional(),
    object_min_score: num(R.object_min_score).optional(),
    object_every_n: int(R.object_every_n).optional(),
    hand_min_detection: num(R.hand_min_detection).optional(),
    hand_min_presence: num(R.hand_min_presence).optional(),
    hand_min_tracking: num(R.hand_min_tracking).optional(),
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

export const ProjectCreateSchema = z
  .object({
    name: z.string().min(1).max(200),
    settings: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const ProjectPatchSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    settings: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const TrackCreateSchema = z
  .object({
    kind: z.enum(["video", "audio", "text"]).optional(),
    name: z.string().min(1).max(120),
    sort: z.number().int().min(0).max(1000).optional(),
  })
  .strict();

export const TimelineItemCreateSchema = z
  .object({
    track_id: z.string().min(1),
    source_kind: z.enum(["video", "clip", "capture"]),
    source_id: z.string().min(1),
    in_ms: z.number().int().nonnegative().optional(),
    out_ms: z.number().int().nonnegative().nullable().optional(),
    start_ms: z.number().int().nonnegative().optional(),
    duration_ms: z.number().int().positive().nullable().optional(),
    text: z.string().max(2000).nullable().optional(),
    sort: z.number().int().min(0).max(10000).optional(),
  })
  .strict();

export const AssetCreateSchema = z
  .object({
    name: z.string().min(1).max(200),
    sku: z.string().max(120).nullable().optional(),
    kind: z.string().max(40).optional(),
    unit: z.string().max(20).optional(),
    critical: z.boolean().optional(),
    detector_label: z.string().max(80).nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const AssetEventCreateSchema = z
  .object({
    camera_id: z.number().int().nonnegative(),
    zone_id: z.string().max(120).nullable().optional(),
    object_track_id: z.string().max(120).nullable().optional(),
    catalog_id: z.string().max(120).nullable().optional(),
    label: z.string().max(80).nullable().optional(),
    type: z.enum(["appeared", "picked", "carried", "placed", "consumed", "missing"]),
    ts_ms: z.number().int().nonnegative(),
    confidence: z.number().min(0).max(1).optional(),
    status: statusEnum.optional(),
    evidence_key: z.string().max(300).nullable().optional(),
  })
  .strict();

export const ObjectAnnotationCreateSchema = z
  .object({
    class_id: z.string().min(1),
    frame_ms: z.number().int().nonnegative(),
    bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
    track_id: z.string().max(120).nullable().optional(),
    source: z.string().max(32).optional(),
    status: statusEnum.optional(),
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
    audio_trigger: z.boolean().optional(),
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
  .object({
    seconds: z.number().min(1).max(120).optional(),
    from_ms: z.number().int().nonnegative().optional(),
    to_ms: z.number().int().nonnegative().optional(),
    from_fid: z.number().int().nonnegative().optional(),
    to_fid: z.number().int().nonnegative().optional(),
    annotation_ids: z.array(z.string().min(1)).max(100).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const hasRange = value.from_ms !== undefined || value.to_ms !== undefined
      || value.from_fid !== undefined || value.to_fid !== undefined;
    if (hasRange && value.seconds !== undefined) {
      ctx.addIssue({ code: "custom", message: "Укажите seconds или range, не оба" });
    }
    if (!hasRange && value.seconds === undefined) value.seconds = 20;
    if (value.from_ms !== undefined && value.to_ms === undefined) {
      ctx.addIssue({ code: "custom", message: "to_ms обязателен" });
    }
    if (value.to_ms !== undefined && value.from_ms === undefined) {
      ctx.addIssue({ code: "custom", message: "from_ms обязателен" });
    }
    if (value.from_fid !== undefined && value.to_fid === undefined) {
      ctx.addIssue({ code: "custom", message: "to_fid обязателен" });
    }
    if (value.to_fid !== undefined && value.from_fid === undefined) {
      ctx.addIssue({ code: "custom", message: "from_fid обязателен" });
    }
    if (value.from_ms !== undefined && value.to_ms !== undefined && value.to_ms <= value.from_ms) {
      ctx.addIssue({ code: "custom", message: "to_ms должен быть больше from_ms" });
    }
    if (value.from_fid !== undefined && value.to_fid !== undefined && value.to_fid <= value.from_fid) {
      ctx.addIssue({ code: "custom", message: "to_fid должен быть больше from_fid" });
    }
  });

export const LiveObjectCreateSchema = z
  .object({
    fid: z.number().int().nonnegative(),
    wall_ms: z.number().int().nonnegative().optional(),
    ts_ms: z.number().int().nonnegative().nullable().optional(),
    bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
    class_id: z.string().min(1).max(160),
    catalog_id: z.string().max(160).nullable().optional(),
    track_id: z.string().max(160).nullable().optional(),
    note: z.string().max(1000).nullable().optional(),
    source: z.enum(["human", "model", "mirage"]).optional(),
    status: statusEnum.optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const [x1, y1, x2, y2] = value.bbox;
    if (![x1, y1, x2, y2].every((n) => n >= 0 && n <= 1)) {
      ctx.addIssue({ code: "custom", message: "bbox должен быть normalized 0..1" });
    }
    if (x2 <= x1 || y2 <= y1) {
      ctx.addIssue({ code: "custom", message: "bbox: x2>x1, y2>y1" });
    }
  });

export const LiveActionCreateSchema = z
  .object({
    start_wall_ms: z.number().int().nonnegative(),
    end_wall_ms: z.number().int().nonnegative(),
    start_fid: z.number().int().nonnegative().nullable().optional(),
    end_fid: z.number().int().nonnegative().nullable().optional(),
    action_class_id: z.string().min(1).max(160),
    track_id: z.string().max(160).nullable().optional(),
    object_annotation_id: z.string().max(160).nullable().optional(),
    note: z.string().max(1000).nullable().optional(),
    capture_id: z.string().max(160).nullable().optional(),
    status: statusEnum.optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.end_wall_ms < value.start_wall_ms) {
      ctx.addIssue({ code: "custom", message: "end_wall_ms >= start_wall_ms" });
    }
  });

export const LiveObjectPatchSchema = z
  .object({
    bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
    class_id: z.string().min(1).max(160).optional(),
    catalog_id: z.string().max(160).nullable().optional(),
    track_id: z.string().max(160).nullable().optional(),
    note: z.string().max(1000).nullable().optional(),
    status: statusEnum.optional(),
    capture_id: z.string().max(160).nullable().optional(),
  })
  .strict();

export const LiveActionPatchSchema = z
  .object({
    action_class_id: z.string().min(1).max(160).optional(),
    track_id: z.string().max(160).nullable().optional(),
    object_annotation_id: z.string().max(160).nullable().optional(),
    note: z.string().max(1000).nullable().optional(),
    status: statusEnum.optional(),
    capture_id: z.string().max(160).nullable().optional(),
  })
  .strict();

export const LiveToDatasetSchema = z
  .object({
    dataset_id: z.string().min(1),
    split: z.enum(["train", "val"]).optional(),
  })
  .strict();
