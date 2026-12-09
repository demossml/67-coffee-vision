import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type ShiftRow } from "@/lib/api";
import { Button, Card, EmptyState, ErrorBox, Metric, PageHeader } from "@/components/ui";

function fmt(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("ru-RU");
}

function duration(shift: ShiftRow) {
  const start = new Date(shift.started_at).getTime();
  const end = shift.ended_at ? new Date(shift.ended_at).getTime() : Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "—";
  const minutes = Math.max(0, Math.round((end - start) / 60000));
  return `${Math.floor(minutes / 60)} ч ${minutes % 60} мин`;
}

export default function Shifts() {
  const qc = useQueryClient();
  const shifts = useQuery({ queryKey: ["shifts"], queryFn: () => api.shifts(), refetchInterval: 15000 });
  const [selected, setSelected] = useState<string | null>(null);
  const summary = useQuery({
    queryKey: ["shift-summary", selected],
    queryFn: () => api.shiftSummary(selected as string),
    enabled: Boolean(selected),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["shifts"] });
  const create = useMutation({ mutationFn: () => api.createShift({}), onSuccess: refresh });
  const close = useMutation({ mutationFn: api.closeShift, onSuccess: refresh });

  const items: ShiftRow[] = shifts.data?.items ?? [];
  const open = items.find((s) => !s.ended_at);
  const error = (create.error ?? close.error ?? shifts.error) as Error | null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Смены"
        subtitle="Ручные смены и KPI из локальных данных: события, чеки, сверка, треки."
        actions={
          <Button disabled={Boolean(open) || create.isPending} onClick={() => create.mutate()}>
            Открыть смену
          </Button>
        }
      />
      {error ? <ErrorBox message={error.message} /> : null}
      {open ? <p className="text-xs text-ink-muted">Открыта смена с {fmt(open.started_at)}</p> : null}

      {items.length === 0 ? (
        <Card className="p-4">
          <EmptyState title="Смен пока нет" hint="Откройте смену перед началом работы." />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-2">
            {items.map((shift) => (
              <Card key={shift.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button className="text-left" onClick={() => setSelected(shift.id)}>
                    <div className="text-sm font-medium">
                      {fmt(shift.started_at)} → {shift.ended_at ? fmt(shift.ended_at) : "сейчас"}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {duration(shift)} · {shift.note ?? "без заметки"}
                    </div>
                  </button>
                  <div className="flex gap-2">
                    <Button size="sm" variant="ghost" onClick={() => setSelected(shift.id)}>
                      Детали
                    </Button>
                    {!shift.ended_at ? (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={close.isPending}
                        onClick={() => close.mutate(shift.id)}
                      >
                        Закрыть
                      </Button>
                    ) : null}
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <Card className="h-fit p-4">
            <h2 className="mb-2 text-sm font-medium">Сводка смены</h2>
            {!selected ? (
              <p className="text-xs text-ink-muted">Выберите смену.</p>
            ) : summary.isLoading ? (
              <p className="text-xs text-ink-muted">Загрузка…</p>
            ) : summary.data ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Metric label="События" value={summary.data.event_total} />
                  <Metric label="Чеки" value={summary.data.receipts.count} />
                  <Metric label="Сумма чеков" value={summary.data.receipts.total.toFixed(2)} />
                  <Metric label="Треки" value={summary.data.tracks} />
                </div>
                <div className="text-xs">
                  <div className="mb-1 font-medium">Статусы событий</div>
                  {Object.keys(summary.data.events).length === 0 ? (
                    <span className="text-ink-muted">нет событий</span>
                  ) : (
                    <ul>
                      {Object.entries(summary.data.events).map(([status, count]) => (
                        <li key={status}>
                          {status}: {count}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="text-xs">
                  <div className="mb-1 font-medium">Сверка</div>
                  {Object.keys(summary.data.reconciliation).length === 0 ? (
                    <span className="text-ink-muted">нет чеков в окне</span>
                  ) : (
                    <ul>
                      {Object.entries(summary.data.reconciliation).map(([status, count]) => (
                        <li key={status}>
                          {status}: {count}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Не удалось загрузить сводку.</p>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
