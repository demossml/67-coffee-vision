/** Общие контракты и константы 6.7 COFFEE VISION STUDIO (API + Web). */

export const PRODUCT = "6.7 COFFEE VISION STUDIO";
export const API_VERSION = "v1";

export interface Range {
  min: number;
  max: number;
}

export const SETTING_RANGES = {
  analysis_fps: { min: 1, max: 15 },
  stream_jpeg_quality: { min: 40, max: 95 },
  process_width: { min: 320, max: 1280 },
  process_height: { min: 180, max: 720 },
  stream_max_fps: { min: 1, max: 30 },
  retention_video_days: { min: 0, max: 3650 },
  retention_clip_days: { min: 0, max: 3650 },
  ring_seconds: { min: 30, max: 120 },
  ring_max_mb: { min: 32, max: 512 },
  emit_fps: { min: 1, max: 30 },
  review_width: { min: 640, max: 1920 },
  review_height: { min: 360, max: 1080 },
} as const;

export type RuntimeSettingKey = keyof typeof SETTING_RANGES;

export const ASPECT_RANGE: Range = { min: 1.2, max: 2.4 };

export function validAspect(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return false;
  }
  const ratio = width / height;
  return ratio >= ASPECT_RANGE.min && ratio <= ASPECT_RANGE.max;
}

export const DEFAULTS = {
  analysis_fps: 8,
  stream_jpeg_quality: 85,
  process_width: 640,
  process_height: 360,
  stream_max_fps: 15,
  retention_video_days: 0,
  retention_clip_days: 0,
  ring_seconds: 60,
  ring_max_mb: 128,
  emit_fps: 12,
  review_width: 960,
  review_height: 540,
  pose_overlay: true,
  show_points: true,
} as const;

export interface ClassSeed {
  id: string;
  parentId: string | null;
  nameRu: string;
  key: string;
  color: string;
  sort: number;
}

export const DEFAULT_CLASSES: ClassSeed[] = [
  { id: "cls_grinder", parentId: null, nameRu: "Работа с кофемолкой", key: "grinder", color: "#002FA7", sort: 10 },
  { id: "cls_espresso", parentId: null, nameRu: "Работа с кофемашиной", key: "espresso_machine", color: "#001F6B", sort: 20 },
  { id: "cls_dosing", parentId: null, nameRu: "Дозирование кофе", key: "dosing", color: "#3D5AFE", sort: 30 },
  { id: "cls_tamping", parentId: null, nameRu: "Темперовка", key: "tamping", color: "#536DFE", sort: 40 },
  { id: "cls_milk", parentId: null, nameRu: "Работа с молоком", key: "milk_steaming", color: "#7C9CFF", sort: 50 },
  { id: "cls_cup", parentId: null, nameRu: "Работа с чашкой", key: "cup_handling", color: "#90A4AE", sort: 60 },
  { id: "cls_prep", parentId: null, nameRu: "Приготовление напитка", key: "drink_preparation", color: "#00897B", sort: 70 },
  { id: "cls_handover", parentId: null, nameRu: "Выдача заказа", key: "drink_handover", color: "#43A047", sort: 80 },
  { id: "cls_clean", parentId: null, nameRu: "Уборка", key: "cleaning", color: "#FB8C00", sort: 90 },
  { id: "cls_move", parentId: null, nameRu: "Перемещение", key: "movement", color: "#8D6E63", sort: 100 },
  { id: "cls_idle", parentId: null, nameRu: "Простой", key: "idle", color: "#BDBDBD", sort: 110 },
  { id: "cls_other", parentId: null, nameRu: "Другое", key: "other", color: "#78909C", sort: 120 },
];


export interface TrackBox {
  id: string;
  bbox: number[];
  confirmed?: boolean;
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
  act?: {
    win_end_ms: number;
    probs: Record<string, number>;
    cluster?: number;
    novelty?: number;
    model_id: string;
  };
}

export interface Marker {
  id: string;
  camera_id: number;
  ts_ms: number;
  end_ts_ms?: number | null;
  fid?: number | null;
  kind: "point" | "range" | "issue" | "good" | "bad";
  class_id?: string | null;
  track_id?: string | null;
  note?: string | null;
  source: "human" | "ai" | "rule";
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
