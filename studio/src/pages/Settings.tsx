import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { RuntimeSettings } from "@/lib/api";
import { Button, Card, ErrorBox, Metric, PageHeader } from "@/components/ui";

type VideoForm = {
  analysis_fps: string;
  stream_jpeg_quality: string;
  process_width: string;
  process_height: string;
  stream_max_fps: string;
};

function formFrom(data: RuntimeSettings): VideoForm {
  return {
    analysis_fps: String(data.analysis_fps),
    stream_jpeg_quality: String(data.stream_jpeg_quality),
    process_width: String(data.process_width),
    process_height: String(data.process_height),
    stream_max_fps: String(data.stream_max_fps),
  };
}

function NumberField({
  label,
  hint,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-ink-muted">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        className="rounded-md border border-black/10 bg-white px-3 py-2 text-ink tabular-nums focus:border-brand focus:outline-none"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && <span className="text-xs text-ink-muted">{hint}</span>}
    </label>
  );
}

export default function SettingsPage() {
  const qc = useQueryClient();
  const system = useQuery({ queryKey: ["system"], queryFn: api.system, refetchInterval: 2000 });
  const health = useQuery({ queryKey: ["health"], queryFn: api.health });
  const settingsQuery = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const [form, setForm] = useState<VideoForm | null>(null);

  useEffect(() => {
    if (settingsQuery.data && form === null) {
      setForm(formFrom(settingsQuery.data));
    }
  }, [settingsQuery.data, form]);

  const save = useMutation({
    mutationFn: (body: VideoForm) =>
      api.patchSettings({
        analysis_fps: Number(body.analysis_fps),
        stream_jpeg_quality: Number(body.stream_jpeg_quality),
        process_width: Number(body.process_width),
        process_height: Number(body.process_height),
        stream_max_fps: Number(body.stream_max_fps),
      }),
    onSuccess: (data) => {
      setForm(formFrom(data));
      qc.invalidateQueries({ queryKey: ["settings"] });
      qc.invalidateQueries({ queryKey: ["system"] });
    },
  });

  const limits = settingsQuery.data?.limits;
  const update = (patch: Partial<VideoForm>) =>
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (form) save.mutate(form);
  };

  return (
    <div>
      <PageHeader title="Settings" subtitle="Локальная конфигурация Engine" />
      {system.isError && <ErrorBox message={(system.error as Error).message} />}
      {settingsQuery.isError && (
        <ErrorBox message={(settingsQuery.error as Error).message} />
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card title="Видео и анализ" className="md:col-span-2">
          {form ? (
            <form onSubmit={submit} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <NumberField
                  label="FPS анализа поз"
                  hint={limits ? `допустимо ${limits.analysis_fps[0]}–${limits.analysis_fps[1]}` : undefined}
                  value={form.analysis_fps}
                  min={limits?.analysis_fps[0]}
                  max={limits?.analysis_fps[1]}
                  step={0.5}
                  onChange={(v) => update({ analysis_fps: v })}
                />
                <NumberField
                  label="Качество JPEG"
                  hint={
                    limits
                      ? `допустимо ${limits.stream_jpeg_quality[0]}–${limits.stream_jpeg_quality[1]}`
                      : undefined
                  }
                  value={form.stream_jpeg_quality}
                  min={limits?.stream_jpeg_quality[0]}
                  max={limits?.stream_jpeg_quality[1]}
                  step={1}
                  onChange={(v) => update({ stream_jpeg_quality: v })}
                />
                <NumberField
                  label="Целевой FPS стрима"
                  hint={
                    limits
                      ? `допустимо ${limits.stream_max_fps[0]}–${limits.stream_max_fps[1]}`
                      : undefined
                  }
                  value={form.stream_max_fps}
                  min={limits?.stream_max_fps[0]}
                  max={limits?.stream_max_fps[1]}
                  step={1}
                  onChange={(v) => update({ stream_max_fps: v })}
                />
                <NumberField
                  label="Ширина обработки"
                  hint={
                    limits
                      ? `допустимо ${limits.process_width[0]}–${limits.process_width[1]}`
                      : undefined
                  }
                  value={form.process_width}
                  min={limits?.process_width[0]}
                  max={limits?.process_width[1]}
                  step={1}
                  onChange={(v) => update({ process_width: v })}
                />
                <NumberField
                  label="Высота обработки"
                  hint={
                    limits
                      ? `допустимо ${limits.process_height[0]}–${limits.process_height[1]}`
                      : undefined
                  }
                  value={form.process_height}
                  min={limits?.process_height[0]}
                  max={limits?.process_height[1]}
                  step={1}
                  onChange={(v) => update({ process_height: v })}
                />
              </div>

              <p className="text-xs text-ink-muted leading-relaxed">
                Высокие FPS и разрешение повышают нагрузку на CPU. Изменения применяются
                без перезапуска Engine: поток камеры переподключать не нужно. Соотношение
                сторон кадра — от 4:3 до 21:9 (например, 640×360 или 960×540).
              </p>

              {save.isError && <ErrorBox message={(save.error as Error).message} />}

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" variant="primary" disabled={save.isPending}>
                  {save.isPending ? "Сохранение…" : "Сохранить и применить"}
                </Button>
                {save.isSuccess && !save.isPending && (
                  <span className="text-sm text-emerald-700">Применено</span>
                )}
                {system.data && (
                  <span className="text-xs text-ink-muted tabular-nums">
                    Сейчас: анализ {system.data.proc_fps} кадр/с, инференс{" "}
                    {system.data.inference_ms} мс, источник {system.data.src_fps} FPS
                  </span>
                )}
              </div>
            </form>
          ) : (
            <p className="text-sm text-ink-muted">Загрузка настроек…</p>
          )}
        </Card>

        <Card title="Сервер">
          <Metric label="Продукт" value={health.data?.product || "—"} />
          <Metric label="Версия API" value={health.data?.version || "—"} />
          <Metric label="Host" value={system.data?.host ?? "—"} />
          <Metric label="Port" value={system.data?.port ?? "—"} />
          <p className="text-xs text-ink-muted mt-3">
            LAN Mode и токен-авторизация закладываются на Этапе 2–3. По умолчанию только 127.0.0.1.
          </p>
        </Card>
        <Card title="Приватность">
          <p className="text-sm text-ink leading-relaxed">
            Видео не отправляется во внешние сервисы. person_id всегда null до появления трекера.
            Постоянная запись 24/7 не ведётся — только явные клипы и загруженные файлы (см. PROJECT_BLUEPRINT §C2).
          </p>
        </Card>
      </div>
    </div>
  );
}
