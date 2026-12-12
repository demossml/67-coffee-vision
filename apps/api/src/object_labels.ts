/** Классы COCO, которые не должны порождать auto-события "взял/положил". */
const DENY: Record<string, true> = {
  person: true,
  chair: true,
  couch: true,
  bed: true,
  "dining table": true,
  tv: true,
  laptop: true,
  keyboard: true,
  mouse: true,
  remote: true,
  book: true,
  clock: true,
  toilet: true,
  sink: true,
  refrigerator: true,
  "potted plant": true,
  vase: true,
  "hair drier": true,
  toothbrush: true,
};

export function isDeniedObjectLabel(label: unknown): boolean {
  return Object.hasOwn(DENY, String(label ?? "").trim().toLowerCase());
}
