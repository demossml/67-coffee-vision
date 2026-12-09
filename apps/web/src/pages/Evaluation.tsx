import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api, type Experiment } from "@/lib/api";
import { Badge, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

type Metrics = Record<string, unknown>;

function parseMetrics(exp: Experiment): Metrics {
  if (!exp.metrics_json) return {};
  try {
    return JSON.parse(exp.metrics_json) as Metrics;
  } catch {
    return {};
  }
}

function metricValue(metrics: Metrics, keys: string[]): string {
  for (const key of keys) {
    const value = metrics[key];
    if (typeof value === "number") return value.toFixed(3);
  }
  return "—";
}

export default function Evaluation() {
  const experiments = useQuery({ queryKey: ["experiments"], queryFn: () => api.experiments() });
  const [selected, setSelected] = useState<string[]>([]);
  const items: Experiment[] = experiments.data?.items ?? [];

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-3)));

  const compared = items.filter((e) => selected.includes(e.id));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Evaluation"
        subtitle="Метрики экспериментов из локальной базы. Сравнение до трёх запусков."
      />
      {experiments.isError ? <ErrorBox message={(experiments.error as Error).message} /> : null}

      {items.length === 0 ? (
        <Card className="p-4">
          <EmptyState
            title="Экспериментов пока нет"
            hint="Создайте датасет и запустите обучение на экране «Обучение»."
          />
        </Card>
      ) : (
        <Card className="overflow-x-auto p-4">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="px-2 py-2">Сравнить</th>
                <th className="px-2 py-2">Эксперимент</th>
                <th className="px-2 py-2">Алгоритм</th>
                <th className="px-2 py-2">Статус</th>
                <th className="px-2 py-2">Accuracy</th>
                <th className="px-2 py-2">Macro F1</th>
              </tr>
            </thead>
            <tbody>
              {items.map((exp) => {
                const metrics = parseMetrics(exp);
                return (
                  <tr key={exp.id} className="border-t border-black/5">
                    <td className="px-2 py-2">
                      <input
                        type="checkbox"
                        checked={selected.includes(exp.id)}
                        onChange={() => toggle(exp.id)}
                      />
                    </td>
                    <td className="px-2 py-2 font-mono text-xs">{exp.id}</td>
                    <td className="px-2 py-2">{exp.algorithm ?? "—"}</td>
                    <td className="px-2 py-2">
                      <Badge tone={exp.status === "done" ? "ok" : exp.status === "error" ? "err" : "neutral"}>
                        {exp.status}
                      </Badge>
                    </td>
                    <td className="px-2 py-2">{metricValue(metrics, ["accuracy", "val_accuracy"])}</td>
                    <td className="px-2 py-2">{metricValue(metrics, ["macro_f1", "f1_macro"])}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {compared.length > 0 ? (
        <Card className="p-4">
          <h2 className="mb-3 text-sm font-medium">Сравнение выбранных</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {compared.map((exp) => {
              const metrics = parseMetrics(exp);
              return (
                <div key={exp.id} className="rounded border border-black/10 p-3 text-sm">
                  <div className="font-mono text-xs">{exp.id}</div>
                  <div className="text-xs text-ink-muted">{exp.algorithm ?? "—"}</div>
                  <dl className="mt-2 space-y-1 text-xs">
                    {Object.entries(metrics)
                      .filter(([, value]) => typeof value === "number")
                      .slice(0, 8)
                      .map(([key, value]) => (
                        <div key={key} className="flex justify-between gap-2">
                          <dt className="text-ink-muted">{key}</dt>
                          <dd>{(value as number).toFixed(3)}</dd>
                        </div>
                      ))}
                  </dl>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
