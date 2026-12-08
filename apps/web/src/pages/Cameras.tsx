import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type Source } from "@/lib/api";
import { Badge, Button, Card, ErrorBox, PageHeader } from "@/components/ui";

function ago(ms?: number | null): string {
  if (ms === null || ms === undefined) return "нет кадров";
  if (ms < 1500) return "только что";
  return `${Math.round(ms / 1000)} с назад`;
}

export default function Cameras() {
  const qc = useQueryClient();
  const sources = useQuery({ queryKey: ["sources"], queryFn: () => api.sources(), refetchInterval: 3000 });
  const [name, setName] = useState("");
  const [ref, setRef] = useState("");
  const [error, setError] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["sources"] });
  const onError = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  const start = useMutation({ mutationFn: api.startSource, onSuccess: refresh, onError });
  const stop = useMutation({ mutationFn: api.stopSource, onSuccess: refresh, onError });
  const restart = useMutation({ mutationFn: api.restartSource, onSuccess: refresh, onError });
  const remove = useMutation({ mutationFn: api.deleteSource, onSuccess: refresh, onError });
  const create = useMutation({
    mutationFn: () => api.createSource({ name, url_ref: ref.trim().toUpperCase() }),
    onSuccess: () => {
      setName("");
      setRef("");
      refresh();
    },
    onError,
  });

  const items: Source[] = sources.data ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Камеры"
        subtitle="Источники RTSP, состояние воркеров и перезапуск. Переменные окружения CAMERA*_URL задаются в .env."
      />
      {error ? <ErrorBox message={error} /> : null}

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2">ID</th>
              <th className="px-3 py-2">Название</th>
              <th className="px-3 py-2">Ссылка на env</th>
              <th className="px-3 py-2">Статус</th>
              <th className="px-3 py-2">Кадр</th>
              <th className="px-3 py-2">Перезапуски</th>
              <th className="px-3 py-2">Действия</th>
            </tr>
          </thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id} className="border-t border-border/60">
                <td className="px-3 py-2 font-mono text-xs">{s.id}</td>
                <td className="px-3 py-2">{s.name}</td>
                <td className="px-3 py-2 font-mono text-xs">{s.uri_ref}</td>
                <td className="px-3 py-2">
                  <Badge tone={s.running ? "ok" : s.status === "error" ? "err" : "neutral"}>
                    {s.status}
                  </Badge>
                  {s.configured === false ? <Badge tone="warn">env не задан</Badge> : null}
                </td>
                <td className="px-3 py-2 text-xs text-muted">{ago(s.frame_age_ms)}</td>
                <td className="px-3 py-2 text-xs">{s.reconnect_count ?? 0}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="outline" onClick={() => start.mutate(s.id)}>
                      Запустить
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => stop.mutate(s.id)}>
                      Остановить
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => restart.mutate(s.id)}>
                      Перезапустить
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => remove.mutate(s.id)}>
                      Удалить
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-muted">
                  Источники не настроены. Добавьте переменную CAMERA1_URL в .env и перезапустите API.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-medium">Добавить источник</h2>
        <p className="text-xs text-muted">
          URL не хранится в базе: указывается имя переменной окружения, например CAMERA2_URL.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            className="h-9 rounded-md border border-border bg-background px-3 text-sm"
            placeholder="Название"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="h-9 rounded-md border border-border bg-background px-3 font-mono text-sm"
            placeholder="CAMERA2_URL"
            value={ref}
            onChange={(e) => setRef(e.target.value)}
          />
          <Button disabled={!name.trim() || !ref.trim() || create.isPending} onClick={() => create.mutate()}>
            Добавить
          </Button>
        </div>
      </Card>
    </div>
  );
}
