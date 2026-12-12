import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { api, type AssetRow, type ObjectEventRow } from "@/lib/api";
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function fmt(ms: number) {
  return new Date(ms).toLocaleString("ru-RU");
}

export default function Assets() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [detectorLabel, setDetectorLabel] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const assets = useQuery({ queryKey: ["assets"], queryFn: api.assets });
  const events = useQuery({
    queryKey: ["asset-events", selected],
    queryFn: () => api.assetEvents({ catalog_id: selected ?? undefined, limit: 200 }),
  });

  const create = useMutation({
    mutationFn: () => api.createAsset({ name, sku: sku || undefined, detector_label: detectorLabel || undefined }),
    onSuccess: () => {
      setName("");
      setSku("");
      setDetectorLabel("");
      qc.invalidateQueries({ queryKey: ["assets"] });
      toast.success("Объект добавлен");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const items: AssetRow[] = assets.data?.items ?? [];
  const rows: ObjectEventRow[] = events.data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Имущество"
        subtitle="Каталог объектов и события «взял / перенёс / поставил» из live-трекера."
      />

      {assets.isError ? <ErrorBox message={(assets.error as Error).message} /> : null}

      <Card title="Новый объект">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <Label>Название</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Бутылка соуса" />
          </div>
          <div className="min-w-40 flex-1">
            <Label>SKU</Label>
            <Input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SAUCE-1" />
          </div>
          <div className="min-w-40 flex-1">
            <Label>Метка детектора</Label>
            <Input
              value={detectorLabel}
              onChange={(e) => setDetectorLabel(e.target.value)}
              placeholder="bottle"
            />
          </div>
          <Button disabled={!name.trim() || create.isPending} onClick={() => create.mutate()}>
            Добавить
          </Button>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Каталог">
          {items.length === 0 ? (
            <EmptyState title="Каталог пуст" hint="Добавьте объект, чтобы связать события трекера с имуществом." />
          ) : (
            <div className="space-y-2">
              {items.map((asset) => (
                <button
                  key={asset.id}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm ${
                    selected === asset.id ? "border-primary bg-accent" : ""
                  }`}
                  onClick={() => setSelected(asset.id === selected ? null : asset.id)}
                >
                  <span>
                    <span className="font-medium">{asset.name}</span>
                    {asset.sku ? <span className="ml-2 text-xs text-muted-foreground">{asset.sku}</span> : null}
                    {asset.detector_label ? (
                      <span className="ml-2 text-xs text-muted-foreground">[{asset.detector_label}]</span>
                    ) : null}
                  </span>
                  <Badge tone={asset.critical ? "warn" : "neutral"}>{asset.kind}</Badge>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card title={selected ? "История объекта" : "Последние события"}>
          {rows.length === 0 ? (
            <EmptyState title="Событий пока нет" hint="Включите объекты в настройках и выберите зону." />
          ) : (
            <div className="space-y-2">
              {rows.map((event) => (
                <div key={event.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                  <div>
                    <div className="font-medium">
                      {event.type} · {event.label ?? "object"}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {fmt(event.ts_ms)} · зона {event.zone_id ?? "—"} · track {event.object_track_id ?? "—"}
                      {event.catalog_id ? "" : " · не сопоставлено"}
                      {event.fid ? (
                        <a
                          className="ml-2 underline"
                          href={`/api/v1/sources/${event.camera_id}/buffer/frame/${event.fid}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          кадр
                        </a>
                      ) : null}
                    </div>
                  </div>
                  <Badge tone={event.status === "confirmed" ? "ok" : "warn"}>{event.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
