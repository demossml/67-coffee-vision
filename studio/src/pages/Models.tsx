import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Badge, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

export default function Models() {
  const models = useQuery({ queryKey: ["models"], queryFn: api.models });

  return (
    <div>
      <PageHeader
        title="Models"
        subtitle="Реестр моделей. Импорт по URL/файлу — Этап 5"
      />
      {models.isError && <ErrorBox message={(models.error as Error).message} />}
      <div className="grid gap-3">
        {models.data?.items?.map((m) => (
          <Card key={m.id}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="font-medium text-ink">{m.name}</div>
                <div className="text-xs text-ink-muted mt-0.5">
                  {m.id} · {m.task} · {m.format} · v{m.version}
                </div>
                {m.path && (
                  <div className="text-[11px] font-mono text-ink-muted mt-1 truncate">{m.path}</div>
                )}
              </div>
              <Badge tone={m.status === "active" ? "ok" : "neutral"}>{m.status}</Badge>
            </div>
          </Card>
        )) || <EmptyState title="Нет установленных моделей" />}
      </div>
    </div>
  );
}
