import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ReconciliationRow } from "@/lib/api";
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

const STATUS_LABEL: Record<string, string> = {
  matched: "сопоставлено",
  uncertain: "неуверенно",
  unmatched: "не найдено",
  confirmed: "подтверждено",
  rejected: "отклонено",
};

function tone(status: string): "ok" | "warn" | "err" | "neutral" {
  if (status === "confirmed" || status === "matched") return "ok";
  if (status === "rejected" || status === "unmatched") return "err";
  if (status === "uncertain") return "warn";
  return "neutral";
}

function fmt(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("ru-RU");
}

export default function Reconciliation() {
  const qc = useQueryClient();
  const items = useQuery({ queryKey: ["reconciliations"], queryFn: () => api.reconciliations() });
  const report = useQuery({ queryKey: ["reconciliation-report"], queryFn: () => api.reconciliationReport() });
  const run = useMutation({
    mutationFn: api.runReconciliation,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reconciliations"] });
      qc.invalidateQueries({ queryKey: ["reconciliation-report"] });
    },
  });
  const review = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "confirmed" | "rejected" }) =>
      api.patchReconciliation(id, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reconciliations"] });
      qc.invalidateQueries({ queryKey: ["reconciliation-report"] });
    },
  });

  const rows: ReconciliationRow[] = items.data?.items ?? [];
  const summary = run.data;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Сверка"
        subtitle="Правило сопоставляет чек с событием по времени. Решение подтверждает человек, это не автоматический вывод."
        actions={
          <Button disabled={run.isPending} onClick={() => run.mutate()}>
            {run.isPending ? "Сверяю…" : "Запустить сверку"}
          </Button>
        }
      />
      {items.isError ? <ErrorBox message={(items.error as Error).message} /> : null}
      {run.isError ? <ErrorBox message={(run.error as Error).message} /> : null}
      {review.isError ? <ErrorBox message={(review.error as Error).message} /> : null}
      {summary ? (
        <div className="flex flex-wrap gap-3 text-sm">
          <span>Чеков: {summary.receipts}</span>
          <span className="text-green-700">Сопоставлено: {summary.matched}</span>
          <span className="text-amber-700">Неуверенно: {summary.uncertain}</span>
          <span className="text-red-700">Не найдено: {summary.unmatched}</span>
        </div>
      ) : null}

      {report.data ? (
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-medium">Наблюдаемые интервалы</h2>
          <div className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <div className="text-xs text-ink-muted">Всего сверок</div>
              <div className="text-lg">{report.data.summary.total}</div>
            </div>
            <div>
              <div className="text-xs text-ink-muted">Присутствие в зоне, медиана</div>
              <div className="text-lg">
                {report.data.summary.presence.medianMs != null
                  ? `${Math.round(report.data.summary.presence.medianMs / 1000)} с`
                  : "—"}
              </div>
            </div>
            <div>
              <div className="text-xs text-ink-muted">Чек относительно начала присутствия</div>
              <div className="text-lg">
                {report.data.summary.receiptToPresenceStart.medianMs != null
                  ? `${Math.round(report.data.summary.receiptToPresenceStart.medianMs / 1000)} с`
                  : "—"}
              </div>
            </div>
          </div>
          <p className="mt-3 text-xs text-ink-muted">{report.data.summary.note}</p>
        </Card>
      ) : null}

      <Card className="overflow-x-auto p-4">
        {rows.length === 0 ? (
          <EmptyState
            title="Сверок пока нет"
            hint="Импортируйте чеки на экране «Чеки», затем нажмите «Запустить сверку»."
          />
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="px-2 py-2">Чек</th>
                <th className="px-2 py-2">Событие</th>
                <th className="px-2 py-2">Статус</th>
                <th className="px-2 py-2">Основание</th>
                <th className="px-2 py-2">Решение</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-black/5 align-top">
                  <td className="px-2 py-2">
                    <div className="font-mono text-xs">{row.external_id ?? row.receipt_id}</div>
                    <div className="text-xs text-ink-muted">{fmt(row.receipt_ts)}</div>
                    <div className="text-xs">
                      {row.total != null ? `${Number(row.total).toFixed(2)} ${row.currency ?? ""}` : "—"}
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    <div>{row.event_type ?? "—"}</div>
                    <div className="text-xs text-ink-muted">{fmt(row.event_ts)}</div>
                  </td>
                  <td className="px-2 py-2">
                    <Badge tone={tone(row.status)}>{STATUS_LABEL[row.status] ?? row.status}</Badge>
                    <div className="mt-1 text-[11px] text-ink-muted">band: {row.band}</div>
                  </td>
                  <td className="max-w-64 px-2 py-2 text-xs text-ink-muted">{row.reason ?? "—"}</td>
                  <td className="px-2 py-2">
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={review.isPending || row.status === "confirmed"}
                        onClick={() => review.mutate({ id: row.id, status: "confirmed" })}
                      >
                        Подтвердить
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={review.isPending || row.status === "rejected"}
                        onClick={() => review.mutate({ id: row.id, status: "rejected" })}
                      >
                        Отклонить
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
