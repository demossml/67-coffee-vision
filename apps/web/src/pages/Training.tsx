import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { Badge, Button, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

export default function Training() {
  const qc = useQueryClient();
  const [datasetId, setDatasetId] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const datasets = useQuery({ queryKey: ["datasets"], queryFn: api.datasets });
  const experiments = useQuery({
    queryKey: ["experiments"],
    queryFn: api.experiments,
    refetchInterval: 2000,
  });

  const run = useMutation({
    mutationFn: () => api.createExperiment({ dataset_id: datasetId, algorithm: "logistic_regression" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["experiments"] });
      qc.invalidateQueries({ queryKey: ["models"] });
      setErr(null);
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div>
      <PageHeader
        title="Training"
        subtitle="Baseline: логистическая регрессия на средних landmark-векторах"
      />
      {err && (
        <div className="mb-3">
          <ErrorBox message={err} />
        </div>
      )}

      <div className="bg-white rounded-xl border border-black/5 shadow-sm p-4 mb-4 flex flex-col sm:flex-row gap-3 items-start sm:items-end">
        <label className="text-sm flex-1 w-full">
          Датасет
          <select
            className="block w-full mt-1 border border-black/10 rounded-md px-3 py-2"
            value={datasetId}
            onChange={(e) => setDatasetId(e.target.value)}
          >
            <option value="">— выберите —</option>
            {(datasets.data?.items || []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <Button variant="primary" disabled={!datasetId || run.isPending} onClick={() => run.mutate()}>
          Запустить эксперимент
        </Button>
      </div>

      {!experiments.data?.items?.length ? (
        <div className="bg-white rounded-xl border border-black/5 shadow-sm">
          <EmptyState
            title="Экспериментов нет"
            hint="Нужны разметка, анализ поз и датасет. Без sklearn обучение вернёт понятную ошибку."
          />
        </div>
      ) : (
        <ul className="space-y-3">
          {experiments.data.items.map((e) => (
            <li key={e.id} className="bg-white rounded-xl border border-black/5 shadow-sm px-4 py-3 text-sm">
              <div className="flex justify-between gap-2">
                <span className="font-mono text-xs">{e.id}</span>
                <Badge
                  tone={
                    e.status === "done" ? "ok" : e.status === "error" ? "err" : e.status === "running" ? "warn" : "neutral"
                  }
                >
                  {e.status}
                </Badge>
              </div>
              <div className="text-xs text-ink-muted mt-1">
                {e.algorithm} · dataset {e.dataset_id}
                {e.result_model_id ? ` · model ${e.result_model_id}` : ""}
              </div>
              {e.metrics_json && (
                <pre className="text-[11px] bg-surface-muted rounded-md p-2 mt-2 overflow-auto max-h-40">
                  {e.metrics_json}
                </pre>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
