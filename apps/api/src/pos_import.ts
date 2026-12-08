/** Импорт чеков POS из локального JSON — без облака и внешних API. */
export interface ReceiptInput {
  external_id: string;
  ts_utc: string;
  total: number;
  currency: string;
  source: string;
  payload_json: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Каждый чек должен быть объектом");
  }
  return value as Record<string, unknown>;
}

export function parseReceipts(input: unknown): ReceiptInput[] {
  const list = Array.isArray(input)
    ? input
    : asRecord(input).receipts !== undefined
      ? asRecord(input).receipts
      : null;
  if (!Array.isArray(list)) throw new Error("Ожидается массив чеков или {receipts: [...]}");
  if (list.length === 0) throw new Error("Список чеков пуст");

  const seen = new Set<string>();
  return list.map((raw, index) => {
    const item = asRecord(raw);
    const externalId = String(item.external_id ?? "").trim();
    if (!externalId) throw new Error(`Чек #${index + 1}: пустой external_id`);
    if (seen.has(externalId)) throw new Error(`Чек #${index + 1}: duplicate external_id ${externalId}`);
    seen.add(externalId);

    const ts = new Date(String(item.ts_utc ?? ""));
    if (Number.isNaN(ts.getTime())) throw new Error(`Чек #${index + 1}: некорректный ts_utc`);

    const total = Number(item.total);
    if (!Number.isFinite(total) || total < 0) throw new Error(`Чек #${index + 1}: некорректная сумма`);

    return {
      external_id: externalId,
      ts_utc: ts.toISOString(),
      total,
      currency: String(item.currency ?? "RUB").slice(0, 8),
      source: String(item.source ?? "manual").slice(0, 32),
      payload_json: JSON.stringify(item),
    };
  });
}
