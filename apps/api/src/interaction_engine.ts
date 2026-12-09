/** Конечный автомат взаимодействия «рука ↔ предмет». Координаты нормализованы 0..1. */
export type ObjectState =
  | "visible" | "near_hand" | "contact_candidate" | "held_candidate"
  | "held" | "moving" | "placed_candidate" | "placed" | "lost";

export interface Detection {
  id: string;
  label: string;
  score: number;
  bbox: [number, number, number, number];
}

export interface HandFrame {
  kp: number[]; // x,y,z * 1000
}

export interface InteractionEvent {
  type: "object_approached" | "hand_object_contact_candidate" | "object_pickup"
    | "object_moved" | "object_placed" | "object_released" | "object_lost" | "interaction_completed";
  objectId: string;
  label: string;
  status: "candidate" | "confirmed";
  confidence: number;
  ts: number;
  from?: [number, number];
  to?: [number, number];
  states: ObjectState[];
}

export interface EngineConfig {
  nearPad: number;
  moveThreshold: number;
  stillThreshold: number;
  holdFrames: number;
  stillFrames: number;
  lostFrames: number;
}

export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  nearPad: 0.04,
  moveThreshold: 0.02,
  stillThreshold: 0.005,
  holdFrames: 3,
  stillFrames: 4,
  lostFrames: 5,
};

interface TrackState {
  state: ObjectState;
  misses: number;
  nearStreak: number;
  held: boolean;
  start: [number, number];
  center: [number, number];
  prevCenter: [number, number];
  stillStreak: number;
  movedDistance: number;
  states: ObjectState[];
  label: string;
  score: number;
}

const center = (b: number[]): [number, number] => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];

export class InteractionEngine {
  private tracks = new Map<string, TrackState>();

  constructor(private config: EngineConfig = DEFAULT_ENGINE_CONFIG) {}

  update(ts: number, detections: Detection[], hands: HandFrame[]): InteractionEvent[] {
    const events: InteractionEvent[] = [];
    const seen = new Set<string>();

    for (const det of detections) {
      seen.add(det.id);
      const c = center(det.bbox);
      let track = this.tracks.get(det.id);
      if (!track) {
        track = {
          state: "visible", misses: 0, nearStreak: 0, held: false,
          start: c, center: c, prevCenter: c, stillStreak: 0, movedDistance: 0,
          states: ["visible"], label: det.label, score: det.score,
        };
        this.tracks.set(det.id, track);
      }
      track.misses = 0;
      track.prevCenter = track.center;
      track.center = c;

      const near = this.isNear(det.bbox, hands);
      const moved = Math.hypot(c[0] - track.prevCenter[0], c[1] - track.prevCenter[1]);

      if (!track.held && near) {
        track.nearStreak += 1;
        if (track.state === "visible") {
          this.set(track, "near_hand");
          events.push(this.event("object_approached", det, track, ts, "candidate", 0.5));
        }
        if (track.nearStreak >= this.config.holdFrames && track.state === "near_hand") {
          this.set(track, "contact_candidate");
          events.push(this.event("hand_object_contact_candidate", det, track, ts, "candidate", 0.6));
        }
        if (track.state === "contact_candidate" && moved > this.config.moveThreshold) {
          track.held = true;
          track.start = track.prevCenter;
          track.movedDistance = moved;
          this.set(track, "held");
          events.push(this.event("object_pickup", det, track, ts, "confirmed", 0.75));
        }
      }

      if (track.held) {
        track.movedDistance += moved;
        if (moved > this.config.moveThreshold) {
          track.stillStreak = 0;
          if (track.state === "held") this.set(track, "moving");
        } else {
          track.stillStreak += 1;
          if (track.state === "moving") this.set(track, "placed_candidate");
          if (track.state === "placed_candidate" && track.stillStreak >= this.config.stillFrames) {
            this.set(track, "placed");
            events.push(this.event("object_moved", det, track, ts, "confirmed", 0.75, track.start, track.center));
            events.push(this.event("object_placed", det, track, ts, "confirmed", 0.8, track.start, track.center));
            events.push(this.event("interaction_completed", det, track, ts, "confirmed", 0.8, track.start, track.center));
            track.held = false;
            track.movedDistance = 0;
          }
        }
      }

      if (!track.held && !near && track.state !== "visible") {
        track.nearStreak = 0;
        this.set(track, "visible");
      }
    }

    for (const [id, track] of this.tracks) {
      if (seen.has(id)) continue;
      track.misses += 1;
      if (track.misses === this.config.lostFrames) {
        this.set(track, "lost");
        events.push({
          type: "object_lost", objectId: id, label: track.label, status: "candidate",
          confidence: 0.4, ts, states: [...track.states],
        });
      }
      if (track.misses > this.config.lostFrames * 3) this.tracks.delete(id);
    }

    return events;
  }

  private isNear(bbox: number[], hands: HandFrame[]): boolean {
    const [x1, y1, x2, y2] = bbox;
    return hands.some((hand) =>
      Array.from({ length: Math.floor(hand.kp.length / 3) }, (_, i) => i).some((i) => {
        const x = hand.kp[i * 3] / 1000;
        const y = hand.kp[i * 3 + 1] / 1000;
        return x >= x1 - this.config.nearPad && x <= x2 + this.config.nearPad
          && y >= y1 - this.config.nearPad && y <= y2 + this.config.nearPad;
      }),
    );
  }

  private set(track: TrackState, state: ObjectState): void {
    track.state = state;
    track.states.push(state);
    if (track.states.length > 50) track.states.shift();
  }

  private event(
    type: InteractionEvent["type"], det: Detection, track: TrackState, ts: number,
    status: InteractionEvent["status"], confidence: number,
    from?: [number, number], to?: [number, number],
  ): InteractionEvent {
    return {
      type, objectId: det.id, label: det.label, status, confidence, ts,
      from: from ?? track.start, to: to ?? track.center, states: [...track.states],
    };
  }
}
