/**
 * EdgeVision Studio — universal local computer-vision platform.
 * Shared contracts, ranges and defaults used by API + Web.
 *
 * Domain-agnostic: no industry-specific classes or business logic.
 * Everything is configured at runtime (classes, zones, detectors, thresholds).
 */

export const PRODUCT = "EdgeVision Studio";
export const PRODUCT_SHORT = "EdgeVision";
export const API_VERSION = "v1";

export interface Range {
  min: number;
  max: number;
}

/** All runtime settings that can be changed live or via Settings UI. */
export const SETTING_RANGES = {
  // Streaming & analysis
  analysis_fps: { min: 1, max: 30 },
  stream_jpeg_quality: { min: 30, max: 98 },
  process_width: { min: 320, max: 1920 },
  process_height: { min: 180, max: 1080 },
  stream_max_fps: { min: 1, max: 60 },
  emit_fps: { min: 1, max: 60 },

  // Review / export
  review_width: { min: 640, max: 1920 },
  review_height: { min: 360, max: 1080 },

  // Retention
  retention_video_days: { min: 0, max: 3650 },
  retention_clip_days: { min: 0, max: 3650 },
  ring_seconds: { min: 10, max: 300 },
  ring_max_mb: { min: 16, max: 2048 },

  // MediaPipe Pose Landmarker
  pose_num_poses: { min: 1, max: 6 },
  pose_min_detection: { min: 0.1, max: 0.95 },
  pose_min_presence: { min: 0.1, max: 0.95 },
  pose_min_tracking: { min: 0.1, max: 0.95 },

  // MediaPipe Hand Landmarker
  hand_num_hands: { min: 1, max: 4 },
  hand_min_detection: { min: 0.1, max: 0.95 },
  hand_min_presence: { min: 0.1, max: 0.95 },
  hand_min_tracking: { min: 0.1, max: 0.95 },

  // MediaPipe Face Landmarker
  face_num_faces: { min: 1, max: 4 },
  face_min_detection: { min: 0.1, max: 0.95 },
  face_min_presence: { min: 0.1, max: 0.95 },
  face_min_tracking: { min: 0.1, max: 0.95 },

  // Object detector
  object_min_score: { min: 0.05, max: 0.95 },
  object_every_n: { min: 1, max: 30 },

  // Tracker
  tracker_iou_threshold: { min: 0.1, max: 0.9 },
  tracker_max_age: { min: 5, max: 120 },
  tracker_min_hits: { min: 1, max: 10 },

  // Active learning / novelty
  novelty_threshold: { min: 0.05, max: 0.95 },
  uncertainty_threshold: { min: 0.1, max: 0.9 },
  active_learning_batch: { min: 4, max: 128 },

  // Overlay / visual
  skeleton_thickness: { min: 1, max: 6 },
  point_radius: { min: 1, max: 8 },
} as const;

export type RuntimeSettingKey = keyof typeof SETTING_RANGES;

export const ASPECT_RANGE: Range = { min: 1.0, max: 2.5 };

export function validAspect(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return false;
  }
  const ratio = width / height;
  return ratio >= ASPECT_RANGE.min && ratio <= ASPECT_RANGE.max;
}

/** Default values applied on first start / reset. */
export const DEFAULTS = {
  analysis_fps: 10,
  stream_jpeg_quality: 82,
  process_width: 640,
  process_height: 360,
  stream_max_fps: 20,
  emit_fps: 15,
  review_width: 960,
  review_height: 540,
  retention_video_days: 0,
  retention_clip_days: 30,
  ring_seconds: 90,
  ring_max_mb: 256,

  // Detectors on/off
  pose_enabled: true,
  hands_enabled: true,
  face_enabled: false,
  object_enabled: false,
  object_min_score: 0.3,
  object_every_n: 5,

  // Pose
  pose_num_poses: 2,
  pose_min_detection: 0.5,
  pose_min_presence: 0.5,
  pose_min_tracking: 0.5,
  pose_overlay: true,
  show_points: true,
  show_skeleton: true,

  // Hands
  hand_num_hands: 2,
  hand_min_detection: 0.5,
  hand_min_presence: 0.5,
  hand_min_tracking: 0.5,
  hand_overlay: true,

  // Face
  face_num_faces: 1,
  face_min_detection: 0.5,
  face_min_presence: 0.5,
  face_min_tracking: 0.5,
  face_overlay: false,

  // Tracker
  tracker_iou_threshold: 0.3,
  tracker_max_age: 30,
  tracker_min_hits: 3,

  // Active learning
  novelty_threshold: 0.35,
  uncertainty_threshold: 0.45,
  active_learning_batch: 16,
  auto_suggest_labels: true,
  explain_detections: true,

  // Visual
  skeleton_thickness: 2,
  point_radius: 3,
  theme: "dark" as "dark" | "light" | "system",
  language: "ru" as "ru" | "en",
} as const;

export type DefaultKey = keyof typeof DEFAULTS;

/** Seed action classes — generic, domain-agnostic. User can freely edit / add / delete. */
export interface ClassSeed {
  id: string;
  parentId: string | null;
  nameRu: string;
  nameEn: string;
  key: string;
  color: string;
  sort: number;
}

export const DEFAULT_CLASSES: ClassSeed[] = [
  { id: "cls_person_enter", parentId: null, nameRu: "Вход человека", nameEn: "Person enter", key: "person_enter", color: "#22C55E", sort: 10 },
  { id: "cls_person_exit", parentId: null, nameRu: "Выход человека", nameEn: "Person exit", key: "person_exit", color: "#EF4444", sort: 20 },
  { id: "cls_interaction", parentId: null, nameRu: "Взаимодействие", nameEn: "Interaction", key: "interaction", color: "#3B82F6", sort: 30 },
  { id: "cls_work", parentId: null, nameRu: "Рабочее действие", nameEn: "Work action", key: "work_action", color: "#8B5CF6", sort: 40 },
  { id: "cls_object_handle", parentId: null, nameRu: "Работа с объектом", nameEn: "Object handling", key: "object_handling", color: "#06B6D4", sort: 50 },
  { id: "cls_gesture", parentId: null, nameRu: "Жест", nameEn: "Gesture", key: "gesture", color: "#F59E0B", sort: 60 },
  { id: "cls_idle", parentId: null, nameRu: "Простой / ожидание", nameEn: "Idle", key: "idle", color: "#94A3B8", sort: 70 },
  { id: "cls_anomaly", parentId: null, nameRu: "Аномалия / необычное", nameEn: "Anomaly", key: "anomaly", color: "#F43F5E", sort: 80 },
  { id: "cls_other", parentId: null, nameRu: "Другое", nameEn: "Other", key: "other", color: "#64748B", sort: 90 },
];

/* ---------- Frame / track / marker contracts (unchanged core) ---------- */

export interface TrackBox {
  id: string;
  bbox: number[]; // [x1, y1, x2, y2] normalized 0..1
  confirmed?: boolean;
  score?: number;
}

export interface LandmarkSet {
  /** MediaPipe pose: 33 landmarks × (x,y,z,visibility) flattened or as array of points */
  pose?: number[];
  /** Hands: up to N hands */
  hands?: Array<{ landmarks: number[]; handedness?: string; score?: number }>;
  /** Faces */
  faces?: Array<{ landmarks: number[]; score?: number }>;
}

export interface FrameMetaV2 {
  v: 2;
  fid: number;
  ts_ms: number;
  wall_ms: number;
  w: number;
  h: number;
  sizes: { clean: number; burned?: number };
  poses: Array<{ tid: string | null; kp: number[] }>;
  tracks: TrackBox[];
  zones: string[];
  /** Action / cluster inference window */
  act?: {
    win_end_ms: number;
    probs: Record<string, number>;
    cluster?: number;
    novelty?: number;
    uncertainty?: number;
    model_id: string;
    explanation?: string; // short human-readable reason from the model
  };
  /** Optional multi-detector summary */
  detectors?: {
    pose_count: number;
    hand_count: number;
    face_count: number;
  };
}

export interface Marker {
  id: string;
  camera_id: number;
  ts_ms: number;
  end_ts_ms?: number | null;
  fid?: number | null;
  kind: "point" | "range" | "issue" | "good" | "bad" | "suggestion";
  class_id?: string | null;
  track_id?: string | null;
  note?: string | null;
  source: "human" | "ai" | "rule" | "active_learning";
  confidence?: number | null;
  event_id?: string | null;
  capture_id?: string | null;
  created_at: string;
}

export interface Overlay {
  id: string;
  owner_kind: "marker" | "capture" | "event";
  owner_id: string;
  kind: "point" | "arrow" | "line" | "rect" | "roi" | "polygon" | "brush" | "text";
  pts: number[][];
  style?: Record<string, unknown>;
  frame_ref?: { fid?: number; ts_ms: number };
  visible?: { mode: "frame" | "span" | "follow"; from_ms?: number; to_ms?: number };
  track_id?: string | null;
  purpose?: string | null;
}

export interface Capture {
  id: string;
  camera_id: number;
  kind: "marker" | "event" | "range" | "pause" | "auto";
  t0_ms: number;
  t1_ms?: number | null;
  fps?: number | null;
  width?: number | null;
  height?: number | null;
  frame_count?: number | null;
  mp4_key?: string | null;
  meta_key?: string | null;
  status: "recording" | "ready" | "failed" | "skipped_quota";
  pinned?: number;
  redacted?: number;
}

/** Explanation payload returned by the local assistant / model. */
export interface Explanation {
  summary: string;
  confidence: number;
  factors: Array<{ name: string; weight: number; detail?: string }>;
  suggested_class_id?: string | null;
  novelty_score?: number;
  limitations: string[];
}
