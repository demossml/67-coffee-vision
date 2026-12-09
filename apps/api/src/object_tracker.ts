/** Прототип трекинга предметов: IoU + центр, без ReID и без идентичности людей. */
export interface ObjectDetection {
  label: string;
  score: number;
  bbox: [number, number, number, number];
}

export interface TrackedObject {
  id: string;
  label: string;
  bbox: [number, number, number, number];
  center: [number, number];
  score: number;
  firstSeen: number;
  lastSeen: number;
  misses: number;
  history: Array<[number, number]>;
}

function iou(a: number[], b: number[]): number {
  const [ax1, ay1, ax2, ay2] = a;
  const [bx1, by1, bx2, by2] = b;
  const ix1 = Math.max(ax1, bx1);
  const iy1 = Math.max(ay1, by1);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);
  const inter = Math.max(0, ix2 - ix1) * Math.max(0, iy2 - iy1);
  if (inter <= 0) return 0;
  const areaA = Math.max(0, ax2 - ax1) * Math.max(0, ay2 - ay1);
  const areaB = Math.max(0, bx2 - bx1) * Math.max(0, by2 - by1);
  return inter / (areaA + areaB - inter);
}

function center(bbox: number[]): [number, number] {
  return [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2];
}

export class ObjectTracker {
  private tracks = new Map<string, TrackedObject>();
  private nextId = 1;

  constructor(
    private readonly iouThreshold = 0.3,
    private readonly maxMisses = 10,
  ) {}

  update(detections: ObjectDetection[], ts: number): TrackedObject[] {
    const used = new Set<string>();
    const assigned = new Set<number>();
    const pairs: Array<{ id: string; index: number; score: number }> = [];

    for (const [id, track] of this.tracks) {
      detections.forEach((det, index) => {
        if (det.label !== track.label) return;
        const score = iou(track.bbox, det.bbox);
        if (score >= this.iouThreshold) pairs.push({ id, index, score });
      });
    }
    pairs.sort((a, b) => b.score - a.score);

    for (const pair of pairs) {
      if (used.has(pair.id) || assigned.has(pair.index)) continue;
      used.add(pair.id);
      assigned.add(pair.index);
      const track = this.tracks.get(pair.id)!;
      const det = detections[pair.index];
      track.bbox = det.bbox;
      track.center = center(det.bbox);
      track.score = det.score;
      track.lastSeen = ts;
      track.misses = 0;
      track.history.push(track.center);
      if (track.history.length > 50) track.history.shift();
    }

    detections.forEach((det, index) => {
      if (assigned.has(index)) return;
      const id = `obj_${this.nextId++}`;
      this.tracks.set(id, {
        id,
        label: det.label,
        bbox: det.bbox,
        center: center(det.bbox),
        score: det.score,
        firstSeen: ts,
        lastSeen: ts,
        misses: 0,
        history: [center(det.bbox)],
      });
    });

    for (const [id, track] of this.tracks) {
      if (track.lastSeen === ts) continue;
      track.misses += 1;
      if (track.misses > this.maxMisses) this.tracks.delete(id);
    }

    return [...this.tracks.values()];
  }

  active(): TrackedObject[] {
    return [...this.tracks.values()];
  }
}
