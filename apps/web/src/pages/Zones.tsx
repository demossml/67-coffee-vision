import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type Zone } from "@/lib/api";
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

const PURPOSES = [
  { value: "workplace", label: "Рабочее место" },
  { value: "work", label: "Рабочая зона" },
  { value: "prep", label: "Приготовление" },
  { value: "counter", label: "Точка обслуживания" },
  { value: "service", label: "Сервис" },
  { value: "passage", label: "Проход" },
  { value: "entrance", label: "Вход" },
  { value: "other", label: "Другое" },
];

function parsePolygon(zone: Zone): number[][] {
  try {
    const parsed = JSON.parse(zone.polygon_json) as number[][];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function Zones() {
  const qc = useQueryClient();
  const zones = useQuery({ queryKey: ["zones"], queryFn: () => api.zones() });
  const [cameraId, setCameraId] = useState(1);
  const [points, setPoints] = useState<number[][]>([]);
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("workplace");
  const [audioTrigger, setAudioTrigger] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frame, setFrame] = useState(0);

  const refresh = () => qc.invalidateQueries({ queryKey: ["zones"] });
  const onError = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  const save = useMutation({
    mutationFn: () =>
      api.saveZone({
        camera_id: cameraId,
        name: name.trim(),
        purpose,
        audio_trigger: audioTrigger,
        polygon: points,
      }),
    onSuccess: () => {
      setPoints([]);
      setName("");
      setError(null);
      refresh();
    },
    onError,
  });
  const remove = useMutation({ mutationFn: api.deleteZone, onSuccess: refresh, onError });

  const items = zones.data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Зоны"
        subtitle="Полигоны в нормализованных координатах. События входа и выхода пишутся в журнал событий."
      />
      {error ? <ErrorBox message={error} /> : null}

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="h-9 rounded-md border border-border bg-background px-3 text-sm"
            value={cameraId}
            onChange={(e) => setCameraId(Number(e.target.value))}
          >
            {[1, 2].map((id) => (
              <option key={id} value={id}>
                Камера {id}
              </option>
            ))}
          </select>
          <Button variant="outline" size="sm" onClick={() => setFrame((v) => v + 1)}>
            Обновить кадр
          </Button>
          <input
            className="h-9 rounded-md border border-border bg-background px-3 text-sm"
            placeholder="Название зоны"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <select
            className="h-9 rounded-md border border-border bg-background px-3 text-sm"
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
          >
            {PURPOSES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={audioTrigger}
              onChange={(e) => setAudioTrigger(e.target.checked)}
            />
            запись звука
          </label>
          <Button
            size="sm"
            disabled={points.length < 3 || !name.trim() || save.isPending}
            onClick={() => save.mutate()}
          >
            Сохранить зону
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPoints([])}>
            Очистить
          </Button>
        </div>

        <div className="relative inline-block max-w-full">
          <img
            key={frame}
            src={`${api.snapshotUrl(cameraId)}?t=${frame}`}
            alt="Кадр камеры"
            className="max-h-[520px] w-full rounded-md border border-border object-contain"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.opacity = "0.25";
            }}
          />
          <svg
            viewBox="0 0 1 1"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full cursor-crosshair"
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const x = (e.clientX - box.left) / box.width;
              const y = (e.clientY - box.top) / box.height;
              setPoints((prev) => [...prev, [Number(x.toFixed(4)), Number(y.toFixed(4))]]);
            }}
          >
            {items
              .filter((z) => z.camera_id === cameraId)
              .map((z) => {
                const poly = parsePolygon(z);
                if (poly.length < 3) return null;
                return (
                  <polygon
                    key={z.id}
                    points={poly.map(([x, y]) => `${x},${y}`).join(" ")}
                    fill="rgba(0,47,167,0.15)"
                    stroke="rgba(0,47,167,0.8)"
                    strokeWidth={0.003}
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
            {points.length > 0 ? (
              <polygon
                points={points.map(([x, y]) => `${x},${y}`).join(" ")}
                fill="rgba(220,38,38,0.15)"
                stroke="rgba(220,38,38,0.9)"
                strokeWidth={0.003}
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
            {points.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={0.006} fill="rgba(220,38,38,0.9)" />
            ))}
          </svg>
        </div>
        <p className="text-xs text-muted">
          Клик по кадру добавляет точку. Нужно не меньше трёх точек. Если кадр не загрузился,
          запустите камеру в разделе «Камеры».
        </p>
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 text-sm font-medium">Зоны камеры {cameraId}</h2>
        {items.filter((z) => z.camera_id === cameraId).length === 0 ? (
          <EmptyState title="Зон пока нет" hint="Нарисуйте полигон на кадре и сохраните." />
        ) : (
          <ul className="space-y-2">
            {items
              .filter((z) => z.camera_id === cameraId)
              .map((z) => (
                <li key={z.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2">
                    <span>{z.name}</span>
                    <Badge tone="neutral">{z.purpose ?? "—"}</Badge>
                    <span className="text-xs text-muted">
                      {parsePolygon(z).length} точек · v{z.version ?? 1}
                    </span>
                  </div>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setPoints(parsePolygon(z))}>
                      Загрузить
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => remove.mutate(z.id)}>
                      Удалить
                    </Button>
                  </div>
                </li>
              ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
