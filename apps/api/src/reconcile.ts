/** Сопоставление чека с событием по времени. Правило, а не «уверенность модели». */
export interface ReceiptLike {
  id: string;
  ts_utc: string;
}

export interface EventLike {
  id: string;
  ts_utc?: string | null;
  type: string;
  duration_ms?: number | null;
  payload_json?: string | null;
}

export type ReconcileStatus = "matched" | "uncertain" | "unmatched";
export type ReconcileBand = "high" | "medium" | "low";

export interface MatchResult {
  status: ReconcileStatus;
  band: ReconcileBand;
  eventId: string | null;
  reason: string;
}

const WINDOW_MS = 10 * 60 * 1000;
const FUTURE_TOLERANCE_MS = 60 * 1000;

function priority(event: EventLike): number {
  if (event.type === "zone_dwell") return 3;
  if (event.type === "zone_exit") return 2;
  if (event.type === "zone_enter") return 1;
  return 0;
}

export function suggestMatch(receipt: ReceiptLike, events: EventLike[]): MatchResult {
  const receiptTs = new Date(receipt.ts_utc).getTime();
  if (Number.isNaN(receiptTs)) {
    return { status: "unmatched", band: "low", eventId: null, reason: "некорректное время чека" };
  }

  const candidates = events
    .filter((event) => {
      if (!event.ts_utc) return false;
      if (priority(event) === 0) return false;
      const ts = new Date(event.ts_utc).getTime();
      if (Number.isNaN(ts)) return false;
      return ts >= receiptTs - WINDOW_MS && ts <= receiptTs + FUTURE_TOLERANCE_MS;
    })
    .map((event) => {
      const delta = Math.abs(new Date(event.ts_utc as string).getTime() - receiptTs);
      const score = priority(event) * 1000 - delta / 1000;
      return { event, delta, score };
    })
    .sort((a, b) => b.score - a.score);

  if (candidates.length === 0) {
    return {
      status: "unmatched",
      band: "low",
      eventId: null,
      reason: "в окне 10 минут нет событий входа/присутствия",
    };
  }

  const best = candidates[0];
  const minutes = Math.round(best.delta / 6000) / 10;
  if (candidates.length > 1 && Math.abs(candidates[1].score - best.score) < 500) {
    return {
      status: "uncertain",
      band: "low",
      eventId: best.event.id,
      reason: `несколько похожих событий рядом (±${minutes} мин)`,
    };
  }
  return {
    status: "matched",
    band: best.delta <= 3 * 60 * 1000 ? "medium" : "low",
    eventId: best.event.id,
    reason: `правило: ${best.event.type} за ${minutes} мин до/после чека`,
  };
}
