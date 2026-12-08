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
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());

  const events = useQuery({ queryKey: ["events"], queryFn: () => api.events(), refetchInterval: 5000 });
  const history = useQuery({
    queryKey: ["event-history", selected],
    queryFn: () => api.eventHistory(selected as string),
    enabled: Boolean(selected),
  });
  const clips = useQuery({
    queryKey: ["clips", selected],
    queryFn: () => api.clips(selected as string),
    enabled: Boolean(selected),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["events"] });

  const review = useMutation({
    mutationFn: ({ id, next }: { id: string; next: string }) => api.patchEvent(id, next),
    onSuccess: (_data, vars) => {
      refresh();
      qc.invalidateQueries({ queryKey: ["event-history", vars.id] });
    },
  });
  const makeClip = useMutation({
    mutationFn: (id: string) => api.createClip(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clips", selected] }),
  });
  const batch = useMutation({
    mutationFn: (next: string) => api.batchEvents([...checked], next),
    onSuccess: () => {
      setChecked(new Set());
      refresh();
    },
  });

  const items = (events.data?.items ?? []).filter((e) => !status || e.status === status);
  const current = items.find((e) => e.id === selected) ?? null;

  const toggle = (id: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div>
      <PageHeader
        title="События"
        subtitle="Результат модели — не факт: подтверждение или отклонение остаётся за человеком"
        actions={
          <div className="flex items-center gap-2">
          <a
            className="rounded-md border border-black/10 bg-white px-3 py-2 text-sm hover:bg-black/5"
            href={api.eventsCsvUrl()}
            download="events.csv"
          >
            Экспорт CSV
          </a>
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
          </div>
        }
      />
      {events.isError && <ErrorBox message={(events.error as Error).message} />}
      {review.isError && <ErrorBox message={(review.error as Error).message} />}
      {batch.isError && <ErrorBox message={(batch.error as Error).message} />}
      {makeClip.isError && <ErrorBox message={(makeClip.error as Error).message} />}

      {items.length === 0 ? (
        <div className="bg-white rounded-xl border border-black/5 shadow-sm">
          <EmptyState
            title="Событий пока нет"
            hint="События появляются из правил зон (вход, выход, длительное присутствие). Распознавание действий пока не подключено."
          />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-black/5 bg-white px-3 py-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={checked.size > 0 && checked.size === items.length}
                  onChange={(e) => setChecked(e.target.checked ? new Set(items.map((i) => i.id)) : new Set())}
                />
                Выбрать все
              </label>
              <span className="text-xs text-ink-muted">выбрано: {checked.size}</span>
              <Button
                variant="secondary"
                disabled={checked.size === 0 || batch.isPending}
                onClick={() => batch.mutate("confirmed")}
              >
                Подтвердить выбранные
              </Button>
              <Button
                variant="danger"
                disabled={checked.size === 0 || batch.isPending}
                onClick={() => batch.mutate("rejected")}
              >
                Отклонить выбранные
              </Button>
            </div>

            {items.map((e: EventRow) => (
              <Card key={e.id} className={selected === e.id ? "ring-1 ring-brand/40" : undefined}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={checked.has(e.id)}
                      onChange={() => toggle(e.id)}
                    />
                    <button className="min-w-0 text-left" onClick={() => setSelected(e.id)}>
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
                      <div className="mt-1 text-xs text-ink-muted">
                        {fmtTime(e.ts_utc)} · камера {e.camera_id ?? "—"} · модель {e.model_id ?? "—"}{" "}
                        {e.model_version ?? ""}
                      </div>
                    </button>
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

          <Card className="h-fit">
            <h2 className="mb-2 text-sm font-medium">Карточка события</h2>
            {!current ? (
              <p className="text-xs text-ink-muted">Выберите событие в списке, чтобы увидеть детали и историю.</p>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{current.type}</span>
                  <Badge tone={STATUS_TONE[current.status] ?? "neutral"}>
                    {STATUS_LABEL[current.status] ?? current.status}
                  </Badge>
                </div>
                <dl className="space-y-1 text-xs text-ink-muted">
                  <div>ID: {current.id}</div>
                  <div>Время: {fmtTime(current.ts_utc)}</div>
                  <div>Камера: {current.camera_id ?? "—"}</div>
                  <div>Длительность: {current.duration_ms != null ? `${Math.round(Number(current.duration_ms) / 1000)} с` : "—"}</div>
                  <div>Модель: {current.model_id ?? "правило"} {current.model_version ?? ""}</div>
                </dl>
                {current.payload_json ? (
                  <pre className="overflow-x-auto rounded bg-black/5 p-2 text-xs">
                    {String(current.payload_json)}
                  </pre>
                ) : null}
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                      Клипы
                    </h3>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!current.video_id || makeClip.isPending}
                      onClick={() => makeClip.mutate(current.id)}
                    >
                      Создать клип
                    </Button>
                  </div>
                  {!current.video_id ? (
                    <p className="text-xs text-ink-muted">
                      Событие без записи: клип можно сделать только для события из видеофайла.
                    </p>
                  ) : (clips.data?.items ?? []).length === 0 ? (
                    <p className="text-xs text-ink-muted">Клипов пока нет.</p>
                  ) : (
                    <div className="space-y-2">
                      {(clips.data?.items ?? []).map((clip) => (
                        <div key={clip.id} className="space-y-1">
                          <video
                            src={api.clipFileUrl(clip.id)}
                            controls
                            className="w-full rounded border border-black/10"
                          />
                          <div className="text-[11px] text-ink-muted">
                            {Math.round(clip.start_ms / 1000)}–{Math.round(clip.end_ms / 1000)} с
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-muted">
                    История решений
                  </h3>
                  {history.isLoading ? (
                    <p className="text-xs text-ink-muted">Загрузка…</p>
                  ) : (history.data?.items ?? []).length === 0 ? (
                    <p className="text-xs text-ink-muted">Решений ещё не было.</p>
                  ) : (
                    <ol className="space-y-1 text-xs">
                      {(history.data?.items ?? []).map((h) => (
                        <li key={h.id}>
                          {fmtTime(h.changed_at)} — {STATUS_LABEL[h.status] ?? h.status}
                          {h.note ? ` (${h.note})` : ""}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
