import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

export default function Datasets() {
  const qc = useQueryClient();
  const [name, setName] = useState("Датасет смены");
  const [err, setErr] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["datasets"], queryFn: api.datasets });
  const create = useMutation({
    mutationFn: () => api.createDataset({ name, val_ratio: 0.2 }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["datasets"] });
      setErr(null);
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div>
      <PageHeader
        title="Datasets"
        subtitle="Сборка train/val из всех подтверждённых аннотаций"
        actions={
          <Button variant="primary" disabled={create.isPending} onClick={() => create.mutate()}>
            Создать из разметки
          </Button>
        }
      />
      {err && (
        <div className="mb-3">
          <ErrorBox message={err} />
        </div>
      )}
      <div className="bg-white rounded-xl border border-black/5 shadow-sm p-4 mb-4">
        <label className="text-sm">
          Название
          <input
            className="ml-2 border border-black/10 rounded-md px-3 py-1.5"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <p className="text-xs text-ink-muted mt-2">
          В датасет попадут все текущие аннотации (split 80/20). Для обучения нужны позы — сначала
          «Анализ» в Библиотеке.
        </p>
      </div>
      {!q.data?.items?.length ? (
        <div className="bg-white rounded-xl border border-black/5 shadow-sm">
          <EmptyState title="Датасетов нет" hint="Сначала разметьте хотя бы несколько интервалов." />
        </div>
      ) : (
        <ul className="space-y-2">
          {q.data.items.map((d) => (
            <li key={d.id} className="bg-white rounded-xl border border-black/5 shadow-sm px-4 py-3 text-sm">
              <div className="font-medium">{d.name}</div>
              <div className="text-xs text-ink-muted font-mono mt-0.5">{d.id}</div>
              {d.stats_json && (
                <pre className="text-[11px] text-ink-muted mt-2 overflow-auto">{d.stats_json}</pre>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
