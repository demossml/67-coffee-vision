import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api, type ActivityRow } from "@/lib/api";
import { Badge, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

const TYPES = ["", "phone_use", "preparing", "serving", "idle", "absent"];

function fmt(ms: number | null | undefined) {
  if (!ms) return "—";
  return new Date(ms).toLocaleTimeString("ru-RU");
}

function duration(ms: number | null | undefined) {
  if (!ms) return "—";
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)} мин ${s % 60} с` : `${s} с`;
}

export default function Activity() {
  const [type, setType] = useState("");
  const activities = useQuery({
    queryKey: ["activities", type],
    queryFn: () => api.activities({ type: type || undefined, limit: 300 }),
    refetchInterval: 5000,
  });
  const items: ActivityRow[] = activities.data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Действия"
        subtitle="Эвристики по позе, кистям, объектам и зонам: телефон, готовка, обслуживание, простой."
        actions={
          <select
            className="h-9 rounded-md border border-border bg-background px-2 text-sm"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            {TYPES.map((value) => (
              <option key={value || "all"} value={value}>
                {value || "все типы"}
              </option>
            ))}
          </select>
        }
      />
      {activities.isError ? <ErrorBox message={(activities.error as Error).message} /> : null}

      {items.length === 0 ? (
        <Card className="p-4">
          <EmptyState title="Действий пока нет" hint="Нужен live-поток с позой и зонами." />
        </Card>
      ) : (
        <Card title="Окна действий">
          <div className="space-y-2">
            {items.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
                <div>
                  <div className="font-medium">{item.type}</div>
                  <div className="text-xs text-muted-foreground">
                    {fmt(item.started_ms)} → {fmt(item.ended_ms)} · {duration(item.duration_ms)} · зона {item.zone_id ?? "—"}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={item.status === "confirmed" ? "ok" : "warn"}>{item.status}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {item.confidence != null ? `${Math.round(item.confidence * 100)}%` : "—"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
