import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Badge, Button, Card, ErrorBox, Metric, PageHeader } from "@/components/ui";
import LiveStage from "@/components/LiveStage";

export default function Live() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState(1);
  const sources = useQuery({ queryKey: ["sources"], queryFn: api.sources, refetchInterval: 2000 });
  const system = useQuery({ queryKey: ["system"], queryFn: api.system, refetchInterval: 1500 });
  const sourceInitialized = useRef(false);

  useEffect(() => {
    const enabled = (sources.data ?? []).filter((source) => source.enabled);
    if (enabled.length === 0) return;
    if (!sourceInitialized.current) {
      // Один раз выбираем живой источник. Дальше не прыгаем между камерами:
      // пользователь сам решает, какую смотреть.
      const healthy = enabled.find(
        (source) => source.status === "connected" && source.frame_age_ms != null && source.frame_age_ms < 5_000,
      );
      setSelected(healthy?.id ?? enabled[0].id);
      sourceInitialized.current = true;
      return;
    }
    if (!enabled.some((source) => source.id === selected)) setSelected(enabled[0].id);
  }, [sources.data, selected]);

  useEffect(() => {
    // При смене источника старый fid/пауза невалидны.
    setPaused(false);
    setFid(null);
    api.focusSource(selected).catch(() => undefined);
  }, [selected]);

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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["system"] });
      qc.invalidateQueries({ queryKey: ["settings"] });
      qc.invalidateQueries({ queryKey: ["live-info", selected] });
    },
  });
  const runtime = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const interactionHistory = useQuery({
    queryKey: ["interactions", selected],
    queryFn: () => api.interactionHistory(selected, 20),
    refetchInterval: 3000,
  });
  const story = useQuery({
    queryKey: ["story", selected],
    queryFn: () => api.story(selected, 10),
    refetchInterval: 3000,
  });
  type ModelForm = {
    num_poses: number; min_detection: number; min_presence: number; min_tracking: number;
    num_hands: number; hand_min_detection: number; hand_min_presence: number; hand_min_tracking: number;
    delegate: "CPU" | "GPU";
    event_dwell_ms: number; event_debounce_ms: number; hysteresis_in: number; hysteresis_out: number;
    event_cooldown_ms: number; event_merge_gap_ms: number;
  };
  const [modelForm, setModelForm] = useState<ModelForm | null>(null);
  useEffect(() => {
    const d = runtime.data;
    if (!d) return;
    setModelForm({
      num_poses: d.num_poses ?? 2, min_detection: d.min_detection ?? 0.5,
      min_presence: d.min_presence ?? 0.5, min_tracking: d.min_tracking ?? 0.5,
      num_hands: d.num_hands ?? 2, hand_min_detection: d.hand_min_detection ?? 0.5,
      hand_min_presence: d.hand_min_presence ?? 0.5, hand_min_tracking: d.hand_min_tracking ?? 0.5,
      delegate: (d.delegate as "CPU" | "GPU") ?? "CPU",
      event_dwell_ms: d.event_dwell_ms ?? 60000,
      event_debounce_ms: d.event_debounce_ms ?? 5000,
      hysteresis_in: d.hysteresis_in ?? 2,
      hysteresis_out: d.hysteresis_out ?? 4,
      event_cooldown_ms: d.event_cooldown_ms ?? 0,
      event_merge_gap_ms: d.event_merge_gap_ms ?? 0,
    });
  }, [runtime.data]);

  const currentSource = (sources.data ?? []).find((source) => source.id === selected);
  const streamSrc = `${api.streamUrl(selected)}?reconnect=${currentSource?.reconnect_count ?? 0}`;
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
  const mirage = useMutation({
    mutationFn: () =>
      api.mirage(selected, {
        sections: ["scene", "objects", "text"],
        fields: ["bbox", "score"],
        max_objects: 10,
        max_text_lines: 6,
      }),
  });
  const mirageResult = mirage.data?.result as
    | {
        scene?: { setting?: string; lighting?: string; atmosphere?: string };
        objects?: { name?: string; score?: number; bbox?: number[] }[];
        text?: { string?: string; score?: number }[];
      }
    | undefined;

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
            {(sources.data ?? []).filter((source) => source.enabled).map((s) => (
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

          <LiveStage
            sourceId={selected}
            streamSrc={streamSrc}
            bufferSrc={effectiveFid ? api.bufferFrameUrl(selected, effectiveFid) : streamSrc}
            paused={paused}
            fid={effectiveFid}
            onPause={() => {
              if (paused) {
                setPaused(false);
                setFid(null);
              } else if (latestFid) {
                setPaused(true);
                setFid(latestFid);
              }
            }}
            onFidChange={(next) => {
              setPaused(true);
              setFid(Math.max(1, Math.min(latestFid ?? next, next)));
            }}
            noFrames={(liveInfo.data?.buffer.frames ?? 0) === 0}
          />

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

          <Card className="space-y-2">
            <h2 className="text-sm font-medium">Взаимодействия</h2>
            {(interactionHistory.data?.items ?? []).length === 0 ? (
              <p className="text-xs text-ink-muted">Подтверждённых взаимодействий нет.</p>
            ) : (
              <ul className="space-y-1 text-xs">
                {(interactionHistory.data?.items ?? []).map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2">
                    <span>
                      {item.type} · {item.label}
                    </span>
                    <span className="text-ink-muted">
                      {item.status} · {Math.round(Number(item.confidence ?? 0) * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">Mirage (локальный VLM)</h2>
              <Button variant="secondary" disabled={mirage.isPending} onClick={() => mirage.mutate()}>
                {mirage.isPending ? "Анализирую…" : "Описать кадр"}
              </Button>
            </div>
            {mirage.error ? (
              <p className="text-xs text-red-600">{(mirage.error as Error).message}</p>
            ) : null}
            {mirageResult ? (
              <div className="space-y-1 text-xs">
                <p>
                  Сцена:{" "}
                  {[mirageResult.scene?.setting, mirageResult.scene?.lighting]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </p>
                <p className="text-ink-muted">
                  Объекты:{" "}
                  {(mirageResult.objects ?? [])
                    .slice(0, 8)
                    .map((o) => `${o.name ?? "?"} ${Math.round(Number(o.score ?? 0) * 100)}%`)
                    .join(", ") || "—"}
                </p>
                {(mirageResult.text ?? []).length > 0 ? (
                  <p className="text-ink-muted">
                    Текст:{" "}
                    {(mirageResult.text ?? [])
                      .slice(0, 6)
                      .map((t) => t.string)
                      .filter(Boolean)
                      .join(" | ")}
                  </p>
                ) : null}
                <p className="text-[11px] text-ink-muted">
                  Инференс: {mirage.data?.inference_ms ?? "—"} мс · кадр #{mirage.data?.fid ?? "—"} · всё
                  локально
                </p>
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                Компактная модель (~22 МБ): сцена, объекты и OCR по текущему кадру. Запуск по кнопке, без
                облака.
              </p>
            )}
          </Card>

          <Card className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">История действий</h2>
              <Badge tone={story.data?.people ? "ok" : "neutral"}>
                live · людей {story.data?.people ?? 0}
              </Badge>
            </div>
            <p className="text-sm leading-relaxed">
              {story.data?.text || "Пока нет наблюдений: события появятся после входа человека в зону."}
            </p>
            <p className="text-[11px] text-ink-muted">
              Описание строится по наблюдениям зон и треков. Это не подтверждение конкретного действия.
            </p>
          </Card>

          {modelForm ? (
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium">Настройки моделей MediaPipe</h2>
                <span className="text-xs text-ink-muted">инференс: {system.data?.inference_ms ?? "—"} мс</span>
              </div>
              {([
                ["Pose (поза): людей", "num_poses", 1, 4, 1],
                ["Pose: min detection (мин. уверенность обнаружения)", "min_detection", 0.1, 0.9, 0.01],
                ["Pose: min presence (мин. уверенность присутствия)", "min_presence", 0.1, 0.9, 0.01],
                ["Pose: min tracking (мин. уверенность трекинга)", "min_tracking", 0.1, 0.9, 0.01],
                ["Hand (кисти): рук", "num_hands", 1, 4, 1],
                ["Hand: min detection (мин. уверенность обнаружения)", "hand_min_detection", 0.1, 0.9, 0.01],
                ["Hand: min presence (мин. уверенность присутствия)", "hand_min_presence", 0.1, 0.9, 0.01],
                ["Hand: min tracking (мин. уверенность трекинга)", "hand_min_tracking", 0.1, 0.9, 0.01],
              ] as const).map(([label, key, min, max, step]) => (
                <label key={key} className="block space-y-1">
                  <span className="flex items-center justify-between text-xs text-ink-muted">
                    <span>{label}</span>
                    <span className="rounded bg-black/5 px-1.5 py-0.5 tabular-nums">{modelForm[key]}</span>
                  </span>
                  <input
                    type="range"
                    className="w-full"
                    min={min}
                    max={max}
                    step={step}
                    value={modelForm[key]}
                    onChange={(e) => setModelForm({ ...modelForm, [key]: Number(e.target.value) })}
                  />
                </label>
              ))}
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-ink-muted">Delegate (вычислитель)</span>
                <select
                  className="h-9 rounded-md border border-border bg-background px-3 text-sm"
                  value={modelForm.delegate}
                  onChange={(e) => setModelForm({ ...modelForm, delegate: e.target.value as "CPU" | "GPU" })}
                >
                  <option value="CPU">CPU</option>
                  <option value="GPU">GPU</option>
                </select>
              </div>
              <div className="border-t pt-3 space-y-1">
                <div className="text-xs font-medium text-ink-muted">События (EventGate)</div>
                {([
                  ["Dwell, мс", "event_dwell_ms", 1000, 600000, 1000],
                  ["Debounce, мс", "event_debounce_ms", 0, 60000, 500],
                  ["Hysteresis in, кадров", "hysteresis_in", 1, 10, 1],
                  ["Hysteresis out, кадров", "hysteresis_out", 1, 20, 1],
                  ["Cooldown, мс", "event_cooldown_ms", 0, 60000, 500],
                  ["Merge gap, мс", "event_merge_gap_ms", 0, 60000, 500],
                ] as const).map(([label, key, min, max, step]) => (
                  <label key={key} className="block space-y-1">
                    <span className="flex items-center justify-between text-xs text-ink-muted">
                      <span>{label}</span>
                      <span className="rounded bg-black/5 px-1.5 py-0.5 tabular-nums">{modelForm[key]}</span>
                    </span>
                    <input
                      type="range"
                      className="w-full"
                      min={min}
                      max={max}
                      step={step}
                      value={modelForm[key]}
                      onChange={(e) => setModelForm({ ...modelForm, [key]: Number(e.target.value) })}
                    />
                  </label>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" disabled={settings.isPending} onClick={() => settings.mutate(modelForm)}>
                  {settings.isPending ? "Применяю…" : "Применить"}
                </Button>
                <span className="text-xs text-ink-muted">Применение перезапустит поток камеры.</span>
              </div>
              {settings.error ? <p className="text-xs text-red-600">{(settings.error as Error).message}</p> : null}
            </Card>
          ) : null}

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
