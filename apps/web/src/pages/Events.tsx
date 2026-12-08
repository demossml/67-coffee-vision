import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type EventRow } from "@/lib/api";
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

const STATUS_TONE: Record<string, "ok" | "warn" | "err" | "neutral"> = {
  confirmed: "ok",
  detected: "neutral",
  uncertain: "warn",
  rejected: "err",
};

const STATUS_LABEL: Record<string, string> = {
  detected: "обнаружено",
  uncertain: "неуверенно",
  confirmed: "подтверждено",
  rejected: "отклонено",
};

function fmtTime(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("ru-RU");
}

export default function Events() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<string>("");
  const events = useQuery({ queryKey: ["events"], queryFn: () => api.events(), refetchInterval: 5000 });
  const review = useMutation({
    mutationFn: ({ id, next }: { id: string; next: string }) => api.patchEvent(id, next),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["events"] }),
  });

  const items = (events.data?.items ?? []).filter((e) => !status || e.status === status);

  return (
    <div>
      <PageHeader
        title="События"
        subtitle="Результат модели — не факт: подтверждение или отклонение остаётся за человеком"
        actions={
          <select
            className="rounded-md border border-black/10 bg-white px-3 py-2 text-sm"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Все статусы</option>
            <option value="detected">Обнаружено</option>
            <option value="uncertain">Неуверенно</option>
            <option value="confirmed">Подтверждено</option>
            <option value="rejected">Отклонено</option>
          </select>
        }
      />
      {events.isError && <ErrorBox message={(events.error as Error).message} />}
      {review.isError && <ErrorBox message={(review.error as Error).message} />}

      {items.length === 0 ? (
        <div className="bg-white rounded-xl border border-black/5 shadow-sm">
          <EmptyState
            title="Событий пока нет"
            hint="Детектор действий ещё не подключён, поэтому база событий пуста. API и ручное подтверждение/отклонение уже готовы — события появятся после подключения модели."
          />
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((e: EventRow) => (
            <Card key={e.id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{e.type}</span>
                    <Badge tone={STATUS_TONE[e.status] ?? "neutral"}>
                      {STATUS_LABEL[e.status] ?? e.status}
                    </Badge>
                    {e.confidence != null && (
                      <span className="text-xs text-ink-muted">
                        confidence {Math.round(Number(e.confidence) * 100)}%
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-ink-muted mt-1">
                    {fmtTime(e.ts_utc)} · камера {e.camera_id ?? "—"} · модель{" "}
                    {e.model_id ?? "—"} {e.model_version ?? ""}
                  </div>
                </div>
                <div className="flex gap-2">
                  {e.status !== "confirmed" && (
                    <Button
                      variant="secondary"
                      disabled={review.isPending}
                      onClick={() => review.mutate({ id: e.id, next: "confirmed" })}
                    >
                      Подтвердить
                    </Button>
                  )}
                  {e.status !== "rejected" && (
                    <Button
                      variant="danger"
                      disabled={review.isPending}
                      onClick={() => review.mutate({ id: e.id, next: "rejected" })}
                    >
                      Отклонить
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
