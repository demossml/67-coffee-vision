/** Эвристики действий по позе, кистям, объектам и зонам. Без биометрии. */
export interface ActivityZone {
  id: string;
  purpose?: string | null;
  polygon: number[][];
}

export interface ActivityObject {
  label: string;
  bbox: number[];
}

export interface ActivityHand {
  kp: number[];
}

export interface ActivityPose {
  kp: number[];
}

export interface ActivityFrame {
  objects: ActivityObject[];
  hands: ActivityHand[];
  poses: ActivityPose[];
  zones: ActivityZone[];
}

export type ActivityType = "phone_use" | "preparing" | "serving" | "idle" | "absent";

export interface ActivityEvent {
  key: string;
  type: ActivityType;
  started_ms: number;
  ended_ms?: number;
  duration_ms?: number;
  zone_id?: string | null;
  confidence: number;
  status: "detected" | "uncertain" | "confirmed" | "stale";
}

interface Active {
  started: number;
  zoneId: string | null;
  confidence: number;
}

function inPolygon(x: number, y: number, polygon: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i] ?? [];
    const [xj, yj] = polygon[j] ?? [];
    if (yi === undefined || yj === undefined) continue;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function handPoints(hand: ActivityHand): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  for (let i = 0; i + 2 < hand.kp.length; i += 3) {
    points.push([hand.kp[i] / 1000, hand.kp[i + 1] / 1000]);
  }
  return points;
}

function posePoints(pose: ActivityPose): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  for (let i = 0; i + 2 < pose.kp.length; i += 4) {
    points.push([pose.kp[i] / 1000, pose.kp[i + 1] / 1000]);
  }
  return points;
}

function center(bbox: number[]): [number, number] {
  return [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2];
}

function distance(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export class ActivityEngine {
  private active = new Map<string, Active>();
  private lastMoveAt: number | null = null;
  private lastHand: [number, number] | null = null;

  flush(ts: number): ActivityEvent[] {
    const events: ActivityEvent[] = [];
    for (const [type, current] of this.active) {
      this.active.delete(type);
      events.push({
        key: type,
        type: type as ActivityType,
        started_ms: current.started,
        ended_ms: ts,
        duration_ms: Math.max(1, ts - current.started),
        zone_id: current.zoneId,
        confidence: current.confidence,
        status: "stale",
      });
    }
    this.lastMoveAt = null;
    this.lastHand = null;
    return events;
  }

  update(ts: number, frame: ActivityFrame): ActivityEvent[] {
    const wanted = new Map<string, { zoneId: string | null; confidence: number }>();
    const hands = frame.hands.flatMap(handPoints);
    const poses = frame.poses.flatMap(posePoints);
    const heads = poses.slice(0, 11);
    const phones = frame.objects.filter((obj) => /phone|cell/i.test(obj.label));

    const phoneInUse = phones.some((phone) => {
      const c = center(phone.bbox);
      return hands.some((hand) => distance(c, hand) < 0.08)
        || heads.some((head) => distance(c, head) < 0.12);
    });
    if (phoneInUse) {
      wanted.set("phone_use", { zoneId: null, confidence: 0.7 });
    }

    for (const zone of phoneInUse ? [] : frame.zones) {
      const purpose = String(zone.purpose ?? "").toLowerCase();
      if (!hands.some(([x, y]) => inPolygon(x, y, zone.polygon))) continue;
      if (/prep|kitchen|bar|station|work/.test(purpose)) {
        wanted.set("preparing", { zoneId: zone.id, confidence: 0.6 });
      }
      if (/counter|service|front|checkout/.test(purpose)) {
        wanted.set("serving", { zoneId: zone.id, confidence: 0.6 });
      }
    }

    const handCenter = hands.length > 0
      ? [
          hands.reduce((sum, p) => sum + p[0], 0) / hands.length,
          hands.reduce((sum, p) => sum + p[1], 0) / hands.length,
        ] as [number, number]
      : null;
    const moving = handCenter && this.lastHand
      ? distance(handCenter, this.lastHand) > 0.01
      : true;
    if (handCenter && moving) {
      this.lastMoveAt = ts;
    }
    this.lastHand = handCenter;
    if (poses.length === 0) {
      wanted.set("absent", { zoneId: null, confidence: 0.9 });
    } else if (
      handCenter &&
      this.lastMoveAt !== null &&
      ts - this.lastMoveAt > 8_000 &&
      !moving
    ) {
      wanted.set("idle", { zoneId: null, confidence: 0.5 });
    }

    const events: ActivityEvent[] = [];
    for (const [type, next] of wanted) {
      if (this.active.has(type)) continue;
      this.active.set(type, { started: ts, zoneId: next.zoneId, confidence: next.confidence });
      events.push({
        key: type,
        type: type as ActivityType,
        started_ms: ts,
        zone_id: next.zoneId,
        confidence: next.confidence,
        status: next.confidence >= 0.7 ? "confirmed" : "uncertain",
      });
      // preparing/serving несовместимы с phone_use по приоритету; телефон уже начат.
    }

    for (const [type, current] of this.active) {
      if (wanted.has(type)) continue;
      this.active.delete(type);
      const duration = Math.max(1, ts - current.started);
      events.push({
        key: type,
        type: type as ActivityType,
        started_ms: current.started,
        ended_ms: ts,
        duration_ms: duration,
        zone_id: current.zoneId,
        confidence: current.confidence,
        status: duration >= 2_000 ? "confirmed" : "uncertain",
      });
    }
    return events;
  }
}
