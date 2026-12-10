import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

export default function Models() {
  const models = useQuery({ queryKey: ["models"], queryFn: api.models });
  const vlm = useQuery({ queryKey: ["vlm-models"], queryFn: api.vlmModels, refetchInterval: 30000 });
  const sources = useQuery({ queryKey: ["sources"], queryFn: api.sources, refetchInterval: 5000 });
  const target =
    sources.data?.find((s) => s.running && s.frame_age_ms != null) ??
    sources.data?.find((s) => s.running) ??
    sources.data?.[0];
  const mirage = vlm.data?.items?.[0];
  const probe = useMutation({
    mutationFn: () => api.mirage(target?.id ?? 1, { sections: ["scene", "objects"], max_objects: 5 }),
  });
  const probeResult = probe.data?.result as
    | { scene?: { setting?: string; lighting?: string }; objects?: { name?: string; score?: number }[] }
    | undefined;

  return (
    <div>
      <PageHeader
        title="Models"
        subtitle="Реестр моделей. Импорт по URL/файлу — Этап 5"
      />

      <div className="mb-4">
        <h2 className="mb-2 text-sm font-medium">Локальные VLM</h2>
        <Card>
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <div className="font-medium text-ink">Cactus Mirage</div>
              <div className="mt-0.5 text-xs text-ink-muted">
                {mirage?.provider ?? "cactus"} · mirage · vlm+ocr · v{mirage?.version ?? "—"}
              </div>
              <div className="mt-1 text-[11px] text-ink-muted">
                кэш весов: {mirage?.cache_mb ?? "—"} МБ
                {mirage?.weights?.length ? ` · ${mirage.weights.join(", ")}` : ""}
              </div>
              {mirage?.last_inference_ms ? (
                <div className="mt-1 text-[11px] text-ink-muted">
                  последний инференс: {mirage.last_inference_ms} мс · наблюдений: {mirage.observations ?? 0}
                </div>
              ) : null}
              {mirage?.error ? <div className="mt-1 text-xs text-red-600">{mirage.error}</div> : null}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                disabled={!target || probe.isPending || mirage?.installed === false}
                onClick={() => probe.mutate()}
              >
                {probe.isPending ? "Проверяю…" : "Проверить на кадре"}
              </Button>
              <Badge tone={mirage?.installed && mirage?.enabled ? "ok" : "neutral"}>
                {mirage?.installed ? (mirage.enabled ? "active" : "disabled") : "missing"}
              </Badge>
            </div>
          </div>
          {probe.error ? (
            <p className="mt-2 text-xs text-red-600">{(probe.error as Error).message}</p>
          ) : null}
          {probeResult ? (
            <p className="mt-2 text-xs text-ink-muted">
              {probeResult.scene?.setting ?? "сцена —"} ·{" "}
              {(probeResult.objects ?? [])
                .map((o) => `${o.name ?? "?"} ${Math.round(Number(o.score ?? 0) * 100)}%`)
                .join(", ") || "объектов нет"}{" "}
              · камера {target?.id ?? "—"} · {probe.data?.inference_ms ?? "—"} мс
            </p>
          ) : null}
        </Card>
      </div>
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
