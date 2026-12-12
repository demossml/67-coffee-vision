import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api, type CameraLogRow } from "@/lib/api";
import { Badge, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

const LEVELS = ["", "info", "warn", "error"];

function fmt(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString("ru-RU");
}

export default function Logs() {
  const [sourceId, setSourceId] = useState<number | "">("");
  const [level, setLevel] = useState("");
  const sources = useQuery({ queryKey: ["sources"], queryFn: api.sources, refetchInterval: 10000 });
  const logs = useQuery({
    queryKey: ["camera-logs", sourceId, level],
    queryFn: () =>
      api.cameraLogs({
        source_id: sourceId === "" ? undefined : Number(sourceId),
        level: level || undefined,
        limit: 500,
      }),
    refetchInterval: 3000,
  });
  const items: CameraLogRow[] = logs.data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Логи камер"
        subtitle="Старт/стоп воркера, смены статуса, ошибки MediaPipe, первый кадр и разрывы потока."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="h-9 rounded-md border border-border bg-background px-2 text-sm"
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value === "" ? "" : Number(e.target.value))}
            >
              <option value="">все камеры</option>
              {(sources.data ?? []).map((source) => (
                <option key={source.id} value={source.id}>
                  {source.name}
                </option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border border-border bg-background px-2 text-sm"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
            >
              {LEVELS.map((value) => (
                <option key={value || "all"} value={value}>
                  {value || "все уровни"}
                </option>
              ))}
            </select>
          </div>
        }
      />
      {logs.isError ? <ErrorBox message={(logs.error as Error).message} /> : null}

      {items.length === 0 ? (
        <Card className="p-4">
          <EmptyState title="Логов пока нет" hint="Они появятся после старта воркера камеры." />
        </Card>
      ) : (
        <Card title={`Последние ${items.length}`}>
          <div className="divide-y">
            {items.map((row) => (
              <div key={row.id} className="flex items-start gap-3 py-2 text-sm">
                <span className="w-16 shrink-0 font-mono text-xs text-muted-foreground">
                  {fmt(row.at)}
                </span>
                <Badge
                  tone={
                    row.level === "error" ? "err" : row.level === "warn" ? "warn" : "neutral"
                  }
                >
                  {row.level}
                </Badge>
                <div className="min-w-0 flex-1">
                  <div>
                    <span className="font-medium">{row.event}</span>
                    <span className="ml-2 text-muted-foreground">{row.message}</span>
                  </div>
                  {row.meta_json && row.meta_json !== "null" ? (
                    <div className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                      {row.meta_json}
                    </div>
                  ) : null}
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">
                  cam {row.source_id ?? "—"}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
