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
