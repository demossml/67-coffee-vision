import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { Badge, Button, Card, ErrorBox, Metric, PageHeader } from "@/components/ui";

export default function Live() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState(1);
  const sources = useQuery({ queryKey: ["sources"], queryFn: api.sources, refetchInterval: 2000 });
  const system = useQuery({ queryKey: ["system"], queryFn: api.system, refetchInterval: 1500 });

  const start = useMutation({
    mutationFn: (id: number) => api.startSource(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["system"] });
      qc.invalidateQueries({ queryKey: ["sources"] });
    },
  });
  const stop = useMutation({
    mutationFn: (id: number) => api.stopSource(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["system"] });
      qc.invalidateQueries({ queryKey: ["sources"] });
    },
  });
  const settings = useMutation({
    mutationFn: api.patchSettings,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["system"] }),
  });

  const streamSrc = api.streamUrl(selected);
  const liveInfo = useQuery({
    queryKey: ["live-info", selected],
    queryFn: () => api.liveInfo(selected),
    refetchInterval: 2000,
  });
  const [paused, setPaused] = useState(false);
  const [fid, setFid] = useState<number | null>(null);
  const latestFid = liveInfo.data?.latest_fid ?? null;
  const oldestFid = Math.max(1, (latestFid ?? 1) - (liveInfo.data?.buffer.frames ?? 0) + 1);
  const effectiveFid = fid ?? latestFid;
  const marker = useMutation({
    mutationFn: () => api.createMarker(selected, { fid: effectiveFid ?? undefined, kind: "point" }),
  });
  const capture = useMutation({ mutationFn: () => api.createCapture(selected, 20) });

  return (
    <div>
      <PageHeader
        title="Live Cameras"
        subtitle="Живой поток и результаты распознавания позы"
        actions={
          <>
            <Button
              variant="primary"
              disabled={start.isPending}
              onClick={() => start.mutate(selected)}
            >
              Старт
            </Button>
            <Button variant="danger" disabled={stop.isPending} onClick={() => stop.mutate(selected)}>
              Стоп
            </Button>
          </>
        }
      />

      {(start.error || stop.error) && (
        <div className="mb-3">
          <ErrorBox message={((start.error || stop.error) as Error).message} />
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-4">
        <div className="flex-1 min-w-0 space-y-3">
          <div className="flex flex-wrap gap-2">
            {(sources.data || [{ id: 1, name: "Камера 1", status: "—" }]).map((s) => (
              <Button
                key={s.id}
                variant={selected === s.id ? "primary" : "secondary"}
                onClick={() => setSelected(s.id)}
              >
                {s.name}
                <Badge tone={s.status === "connected" ? "ok" : "neutral"}>{s.status}</Badge>
              </Button>
            ))}
          </div>

          <div className="bg-black rounded-xl overflow-hidden aspect-video shadow-sm border border-black/10">
            <img
              key={paused && effectiveFid ? api.bufferFrameUrl(selected, effectiveFid) : streamSrc}
              src={paused && effectiveFid ? api.bufferFrameUrl(selected, effectiveFid) : streamSrc}
              alt={`Поток камеры ${selected}`}
              className="w-full h-full object-contain"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Button
              size="sm"
              variant={paused ? "primary" : "secondary"}
              disabled={!latestFid}
              onClick={() => {
                if (paused) {
                  setPaused(false);
                  setFid(null);
                } else {
                  setPaused(true);
                  setFid(latestFid);
                }
              }}
            >
              {paused ? "К live" : "Пауза"}
            </Button>
            <span className="text-xs text-ink-muted">
              буфер {liveInfo.data?.buffer.frames ?? 0} кадров · {Math.round(liveInfo.data?.buffer.seconds ?? 0)} с
            </span>
            <input
              type="range"
              className="min-w-40 flex-1"
              min={oldestFid}
              max={latestFid ?? 1}
              value={effectiveFid ?? 1}
              disabled={!latestFid}
              onChange={(e) => {
                setPaused(true);
                setFid(Number(e.target.value));
              }}
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={!effectiveFid || marker.isPending}
              onClick={() => marker.mutate()}
            >
              Маркер
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={capture.isPending}
              onClick={() => capture.mutate()}
            >
              {capture.isPending ? "Собираю клип…" : "Клип 20 с"}
            </Button>
            {marker.data ? <span className="text-xs text-green-700">маркер сохранён</span> : null}
            {capture.data ? (
              <span className="text-xs text-green-700">клип: {capture.data.frame_count} кадров</span>
            ) : null}
            {marker.error ? <span className="text-xs text-red-600">{(marker.error as Error).message}</span> : null}
            {capture.error ? <span className="text-xs text-red-600">{(capture.error as Error).message}</span> : null}
          </div>

          <div className="flex flex-wrap gap-3 text-sm">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={!!system.data?.pose_overlay}
                onChange={(e) => settings.mutate({ pose_overlay: e.target.checked })}
              />
              Скелет
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={!!system.data?.show_points}
                onChange={(e) => settings.mutate({ show_points: e.target.checked })}
              />
              Точки
            </label>
          </div>
        </div>

        <Card title="Метрики" className="w-full lg:w-64 shrink-0">
          {system.data ? (
            <>
              <Metric label="Статус" value={system.data.camera_status} />
              <Metric label="Люди" value={system.data.people} />
              <Metric label="Src FPS" value={system.data.src_fps} />
              <Metric label="Proc FPS" value={system.data.proc_fps} />
              <Metric label="Инференс" value={`${system.data.inference_ms} мс`} />
              <Metric label="Память" value={`${system.data.memory_mb} МБ`} />
              <Metric label="Load" value={system.data.load} />
              <Metric label="Модель" value={system.data.model_status} />
            </>
          ) : (
            <p className="text-sm text-ink-muted">Нет данных</p>
          )}
        </Card>
      </div>
    </div>
  );
}
