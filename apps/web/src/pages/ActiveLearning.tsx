import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { Badge, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

function fmt(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("ru-RU");
}

export default function ActiveLearning() {
  const queue = useQuery({ queryKey: ["active-learning"], queryFn: () => api.activeLearning(100) });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Очередь проверки"
        subtitle="События без решения и аннотации с низкой уверенностью — что проверить человеку первым."
      />
      {queue.isError ? <ErrorBox message={(queue.error as Error).message} /> : null}
      {queue.data?.items.length === 0 ? (
        <Card className="p-4">
          <EmptyState title="Очередь пуста" hint="Все события обработаны, низкоуверенных аннотаций нет." />
        </Card>
      ) : (
        <div className="space-y-2">
          {(queue.data?.items ?? []).map((item) => (
            <Card key={`${item.kind}-${item.id}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone={item.kind === "event" ? "warn" : "neutral"}>{item.kind}</Badge>
                    <span className="text-sm">{item.label}</span>
                  </div>
                  <div className="text-xs text-ink-muted">
                    {item.ts_utc ? fmt(item.ts_utc) : item.video_id ? `видео ${item.video_id}` : "—"}
                  </div>
                </div>
                <Link
                  className="text-sm text-brand underline"
                  to={
                    item.kind === "annotation" && item.video_id
                      ? `/annotation?video=${item.video_id}&start=${item.start_ms ?? 0}&end=${item.end_ms ?? 0}`
                      : "/events"
                  }
                >
                  Проверить
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
