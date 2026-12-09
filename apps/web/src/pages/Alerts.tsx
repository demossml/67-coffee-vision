import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type AlertRow } from "@/lib/api";
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

const SEVERITY_TONE: Record<string, "warn" | "err" | "neutral"> = {
  warn: "warn",
  err: "err",
};

function fmt(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("ru-RU");
}

export default function Alerts() {
  const qc = useQueryClient();
  const [showAcked, setShowAcked] = useState(false);
  const alerts = useQuery({
    queryKey: ["alerts", showAcked],
    queryFn: () => api.alerts(showAcked ? undefined : "open"),
    refetchInterval: 10000,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["alerts"] });
  const run = useMutation({ mutationFn: api.runAlerts, onSuccess: refresh });
  const ack = useMutation({ mutationFn: api.ackAlert, onSuccess: refresh });

  const items: AlertRow[] = alerts.data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Уведомления"
        subtitle="Локальные правила: камера не в сети, много несопоставленных чеков, ошибки заданий."
        actions={
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={showAcked} onChange={(e) => setShowAcked(e.target.checked)} />
              показывать обработанные
            </label>
            <Button disabled={run.isPending} onClick={() => run.mutate()}>
              Проверить правила
            </Button>
          </div>
        }
      />
      {alerts.isError ? <ErrorBox message={(alerts.error as Error).message} /> : null}
      {run.isError ? <ErrorBox message={(run.error as Error).message} /> : null}
      {run.data ? <p className="text-xs text-ink-muted">Новых уведомлений: {run.data.created}</p> : null}

      {items.length === 0 ? (
        <Card className="p-4">
          <EmptyState title="Открытых уведомлений нет" hint="Проверьте правила вручную или дождитесь следующего запуска." />
        </Card>
      ) : (
        <div className="space-y-2">
          {items.map((alert) => (
            <Card key={alert.id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone={SEVERITY_TONE[alert.severity] ?? "neutral"}>{alert.severity}</Badge>
                    <span className="text-sm font-medium">{alert.kind}</span>
                    {alert.status === "acked" ? <Badge tone="neutral">обработано</Badge> : null}
                  </div>
                  <div className="mt-1 text-sm">{alert.message}</div>
                  <div className="text-xs text-ink-muted">{fmt(alert.created_at)}</div>
                </div>
                {alert.status === "open" ? (
                  <Button size="sm" variant="secondary" disabled={ack.isPending} onClick={() => ack.mutate(alert.id)}>
                    Обработать
                  </Button>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
