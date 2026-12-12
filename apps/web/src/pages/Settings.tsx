import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api, type RuntimeSettings } from "@/lib/api";
import { PageHeader, ErrorBox, Metric } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

type Form = {
  analysis_fps: number;
  stream_jpeg_quality: number;
  process_width: number;
  process_height: number;
  stream_max_fps: number;
  retention_video_days: number;
  num_poses: number;
  min_detection: number;
  min_presence: number;
  min_tracking: number;
  num_hands: number;
  hands_enabled: boolean;
  hand_overlay: boolean;
  objects_enabled: boolean;
  object_min_score: number;
  object_every_n: number;
  hand_min_detection: number;
  hand_min_presence: number;
  hand_min_tracking: number;
  delegate: "CPU" | "GPU";
  retention_clip_days: number;
  pose_overlay: boolean;
  show_points: boolean;
};

function fromSettings(s: RuntimeSettings): Form {
  return {
    analysis_fps: s.analysis_fps,
    stream_jpeg_quality: s.stream_jpeg_quality,
    process_width: s.process_width,
    process_height: s.process_height,
    stream_max_fps: s.stream_max_fps,
    retention_video_days: s.retention_video_days ?? 0,
    num_poses: s.num_poses ?? 2,
    min_detection: s.min_detection ?? 0.5,
    min_presence: s.min_presence ?? 0.5,
    min_tracking: s.min_tracking ?? 0.5,
    num_hands: s.num_hands ?? 2,
    hands_enabled: s.hands_enabled ?? true,
    hand_overlay: s.hand_overlay ?? true,
    objects_enabled: s.objects_enabled ?? false,
    object_min_score: s.object_min_score ?? 0.3,
    object_every_n: s.object_every_n ?? 5,
    hand_min_detection: s.hand_min_detection ?? 0.5,
    hand_min_presence: s.hand_min_presence ?? 0.5,
    hand_min_tracking: s.hand_min_tracking ?? 0.5,
    delegate: (s.delegate as "CPU" | "GPU") ?? "CPU",
    retention_clip_days: s.retention_clip_days ?? 0,
    pose_overlay: s.pose_overlay ?? true,
    show_points: s.show_points ?? true,
  };
}

function SliderRow({
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <Label className="text-foreground">{label}</Label>
          {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Input
            className="h-9 w-20 text-right"
            type="number"
            value={value}
            min={min}
            max={max}
            step={step}
            onChange={(e) => onChange(Number(e.target.value))}
          />
          {unit && <span className="w-8 text-xs text-muted-foreground">{unit}</span>}
        </div>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(v) => onChange(v[0] ?? min)}
      />
    </div>
  );
}

export default function SettingsPage() {
  const qc = useQueryClient();
  const system = useQuery({ queryKey: ["system"], queryFn: api.system, refetchInterval: 3000 });
  const settingsQuery = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const [form, setForm] = useState<Form | null>(null);

  useEffect(() => {
    if (settingsQuery.data) setForm(fromSettings(settingsQuery.data));
  }, [settingsQuery.data]);

  const cleanup = useMutation({
    mutationFn: (dryRun: boolean) => api.retention(dryRun),
    onError: (e: Error) => toast.error(e.message),
  });

  const save = useMutation({
    mutationFn: () => {
      if (!form) throw new Error("Нет формы");
      return api.patchSettings({
        analysis_fps: form.analysis_fps,
        stream_jpeg_quality: form.stream_jpeg_quality,
        process_width: form.process_width,
        process_height: form.process_height,
        stream_max_fps: form.stream_max_fps,
        retention_video_days: form.retention_video_days,
        num_poses: form.num_poses,
        min_detection: form.min_detection,
        min_presence: form.min_presence,
        min_tracking: form.min_tracking,
        num_hands: form.num_hands,
        hands_enabled: form.hands_enabled,
        hand_overlay: form.hand_overlay,
        objects_enabled: form.objects_enabled,
        object_min_score: form.object_min_score,
        object_every_n: form.object_every_n,
        hand_min_detection: form.hand_min_detection,
        hand_min_presence: form.hand_min_presence,
        hand_min_tracking: form.hand_min_tracking,
        delegate: form.delegate,
        retention_clip_days: form.retention_clip_days,
        pose_overlay: form.pose_overlay,
        show_points: form.show_points,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["settings"] });
      qc.invalidateQueries({ queryKey: ["system"] });
      toast.success("Настройки применены");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const limits = settingsQuery.data?.limits;
  const fpsMin = limits?.analysis_fps?.[0] ?? 1;
  const fpsMax = limits?.analysis_fps?.[1] ?? 15;
  const qMin = limits?.stream_jpeg_quality?.[0] ?? 40;
  const qMax = limits?.stream_jpeg_quality?.[1] ?? 95;
  const wMin = limits?.process_width?.[0] ?? 320;
  const wMax = limits?.process_width?.[1] ?? 1280;
  const hMin = limits?.process_height?.[0] ?? 180;
  const hMax = limits?.process_height?.[1] ?? 720;
  const smMin = limits?.stream_max_fps?.[0] ?? 1;
  const smMax = limits?.stream_max_fps?.[1] ?? 30;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Настройки"
        subtitle="Как System Settings: ползунки для стрима и анализа. UI — TypeScript, инференс — Python Engine."
        actions={
          <Button disabled={!form || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Сохранение…" : "Применить"}
          </Button>
        }
      />

      {settingsQuery.isError && (
        <div className="mb-4">
          <ErrorBox message={(settingsQuery.error as Error).message} />
        </div>
      )}

      <div className="space-y-4">
        <Card className="p-4">
          <h2 className="text-sm font-medium">Хранение данных</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Автоудаления нет. Сначала проверьте кандидатов, затем удалите вручную. Видео с разметкой
            и активным анализом пропускаются.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={cleanup.isPending} onClick={() => cleanup.mutate(true)}>
              Проверить старые данные
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={cleanup.isPending || !cleanup.data || cleanup.data.candidates.videos + cleanup.data.candidates.clips === 0}
              onClick={() => cleanup.mutate(false)}
            >
              Удалить по политике
            </Button>
          </div>
          {cleanup.data ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {cleanup.data.dry_run ? "Кандидаты" : "Удалено"}: видео {cleanup.data.candidates.videos}, клипов{" "}
              {cleanup.data.candidates.clips}
              {cleanup.data.skipped.length > 0 ? ` · пропущено: ${cleanup.data.skipped.length}` : ""}
            </p>
          ) : null}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Видео и анализ</CardTitle>
            <CardDescription>
              Выше FPS и разрешение — плавнее Live, выше нагрузка CPU. Меняется без правки .env.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-8">
            {form ? (
              <>
                <SliderRow
                  label="FPS анализа поз"
                  hint="Сколько кадров в секунду прогоняется через MediaPipe"
                  value={form.analysis_fps}
                  min={fpsMin}
                  max={fpsMax}
                  step={0.5}
                  unit="fps"
                  onChange={(analysis_fps) => setForm({ ...form, analysis_fps })}
                />
                <SliderRow
                  label="Макс. FPS MJPEG-стрима"
                  hint="Как часто отдавать JPEG в браузер"
                  value={form.stream_max_fps}
                  min={smMin}
                  max={smMax}
                  step={1}
                  unit="fps"
                  onChange={(stream_max_fps) => setForm({ ...form, stream_max_fps })}
                />
                <SliderRow
                  label="Качество JPEG"
                  hint="Сжатие кадров стрима"
                  value={form.stream_jpeg_quality}
                  min={qMin}
                  max={qMax}
                  step={1}
                  unit="%"
                  onChange={(stream_jpeg_quality) => setForm({ ...form, stream_jpeg_quality })}
                />
                <SliderRow
                  label="Ширина обработки"
                  value={form.process_width}
                  min={wMin}
                  max={wMax}
                  step={16}
                  unit="px"
                  onChange={(process_width) => setForm({ ...form, process_width })}
                />
                <SliderRow
                  label="Высота обработки"
                  value={form.process_height}
                  min={hMin}
                  max={hMax}
                  step={8}
                  unit="px"
                  onChange={(process_height) => setForm({ ...form, process_height })}
                />
                <Separator />
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label>Скелет (overlay)</Label>
                    <p className="text-xs text-muted-foreground">Рисовать позу на кадре</p>
                  </div>
                  <Switch
                    checked={form.pose_overlay}
                    onCheckedChange={(pose_overlay) => setForm({ ...form, pose_overlay })}
                  />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label>Ключевые точки</Label>
                    <p className="text-xs text-muted-foreground">Точки суставов поверх скелета</p>
                  </div>
                  <Switch
                    checked={form.show_points}
                    onCheckedChange={(show_points) => setForm({ ...form, show_points })}
                  />
                </div>
                <Separator />
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label>Hand Landmarker</Label>
                    <p className="text-xs text-muted-foreground">
                      Детекция кистей (требует hand_landmarker.task)
                    </p>
                  </div>
                  <Switch
                    checked={form.hands_enabled}
                    onCheckedChange={(hands_enabled) => setForm({ ...form, hands_enabled })}
                  />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label>Кисти (overlay)</Label>
                    <p className="text-xs text-muted-foreground">Рисовать кисти на кадре</p>
                  </div>
                  <Switch
                    disabled={!form.hands_enabled}
                    checked={form.hand_overlay}
                    onCheckedChange={(hand_overlay) => setForm({ ...form, hand_overlay })}
                  />
                </div>
                <Separator />
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label>Объекты (EfficientDet)</Label>
                    <p className="text-xs text-muted-foreground">
                      Детекция предметов; требует models/efficientdet_lite0.tflite
                    </p>
                  </div>
                  <Switch
                    checked={form.objects_enabled}
                    onCheckedChange={(objects_enabled) => setForm({ ...form, objects_enabled })}
                  />
                </div>
                <SliderRow
                  label="Порог объекта"
                  value={form.object_min_score}
                  min={0.05}
                  max={0.95}
                  step={0.05}
                  onChange={(object_min_score) => setForm({ ...form, object_min_score })}
                />
                <SliderRow
                  label="Каждый N-й кадр"
                  hint="Реже — меньше CPU, но грубее трекинг"
                  value={form.object_every_n}
                  min={1}
                  max={30}
                  step={1}
                  onChange={(object_every_n) => setForm({ ...form, object_every_n })}
                />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Загрузка настроек…</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Система</CardTitle>
            <CardDescription>Локальный режим. Python только для камер и моделей.</CardDescription>
          </CardHeader>
          <CardContent>
            <Metric label="Host" value={system.data?.host ?? "—"} />
            <Metric label="Port" value={system.data?.port ?? "—"} />
            <Metric label="Камера" value={system.data?.camera_status ?? "—"} />
            <Metric label="Модель" value={system.data?.model_status ?? "—"} />
            <Metric label="Proc FPS" value={system.data?.proc_fps ?? "—"} />
            <Metric label="Инференс, мс" value={system.data?.inference_ms ?? "—"} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
