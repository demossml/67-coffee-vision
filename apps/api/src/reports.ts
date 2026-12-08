/** Сводка сверки: наблюдаемые интервалы, без выводов о нарушениях. */
export interface ReconRowLike {
  status: string;
  receipt_ts?: string | null;
  event_ts?: string | null;
  event_duration_ms?: number | null;
}

export interface IntervalStats {
  count: number;
  medianMs: number | null;
  p90Ms: number | null;
}

export interface ReconciliationSummary {
  total: number;
  byStatus: Record<string, number>;
  presence: IntervalStats;
  receiptToPresenceStart: IntervalStats;
  note: string;
}

function percentile(sorted: number[], ratio: number): number | null {
  if (sorted.length === 0) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(ratio * sorted.length) - 1));
  return Math.round(sorted[index]);
}

export function intervalStats(values: number[]): IntervalStats {
  const clean = values.filter((v) => Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  return {
    count: clean.length,
    medianMs: percentile(clean, 0.5),
    p90Ms: percentile(clean, 0.9),
  };
}

export function summarizeReconciliation(rows: ReconRowLike[]): ReconciliationSummary {
  const byStatus: Record<string, number> = {};
  const presence: number[] = [];
  const deltas: number[] = [];

  for (const row of rows) {
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    const duration = Number(row.event_duration_ms ?? NaN);
    if (Number.isFinite(duration) && duration > 0) presence.push(duration);
    if (row.receipt_ts && row.event_ts) {
      const receipt = new Date(row.receipt_ts).getTime();
      const end = new Date(row.event_ts).getTime();
      if (Number.isFinite(receipt) && Number.isFinite(end)) {
        const start = Number.isFinite(duration) && duration > 0 ? end - duration : end;
        deltas.push(receipt - start);
      }
    }
  }

  return {
    total: rows.length,
    byStatus,
    presence: intervalStats(presence),
    receiptToPresenceStart: intervalStats(deltas),
    note:
      "Показаны наблюдаемые интервалы присутствия и разница со временем чека. " +
      "Это не измерение приготовления напитка и не оценка сотрудника.",
  };
}
