/** Политика хранения: какие записи и клипы считать устаревшими. */
export interface DatedRow {
  id?: unknown;
  created_at?: unknown;
  imported_at?: unknown;
}

export function expiredRows<T extends DatedRow>(rows: T[], days: number, now = Date.now()): T[] {
  if (!Number.isFinite(days) || days <= 0) return [];
  const cutoff = now - days * 86_400_000;
  return rows.filter((row) => {
    const raw = (row.created_at ?? row.imported_at) as unknown;
    if (typeof raw !== "string") return false;
    const ts = Date.parse(raw);
    return Number.isFinite(ts) && ts < cutoff;
  });
}
