import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { api, type RenderRow, type TimelineItemRow, type Video } from "@/lib/api";
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function Timeline() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [videoId, setVideoId] = useState("");
  const [inMs, setInMs] = useState("0");
  const [outMs, setOutMs] = useState("5000");

  const projects = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const videos = useQuery({ queryKey: ["videos"], queryFn: api.videos });
  const project = useQuery({
    queryKey: ["project", selected],
    queryFn: () => api.project(selected!),
    enabled: Boolean(selected),
    refetchInterval: 2000,
  });

  const create = useMutation({
    mutationFn: () => api.createProject({ name }),
    onSuccess: (row) => {
      setName("");
      setSelected(row.id);
      qc.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const addTrack = useMutation({
    mutationFn: () => api.createTrack(selected!, { name: "Video 1", kind: "video" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["project", selected] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const addItem = useMutation({
    mutationFn: () => {
      const track = project.data?.tracks[0];
      if (!track || !videoId) throw new Error("Нужна дорожка и видео");
      return api.createTimelineItem(selected!, {
        track_id: track.id,
        source_kind: "video",
        source_id: videoId,
        in_ms: Number(inMs) || 0,
        out_ms: Number(outMs) || null,
      });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["project", selected] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const removeItem = useMutation({
    mutationFn: (itemId: string) => api.deleteTimelineItem(selected!, itemId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["project", selected] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const render = useMutation({
    mutationFn: () => api.renderProject(selected!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["project", selected] });
      toast.success("Рендер поставлен в очередь");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const items: TimelineItemRow[] = project.data?.items ?? [];
  const renders: RenderRow[] = project.data?.renders ?? [];
  const latest = renders.find((row) => row.status === "done");
  const videoItems: Video[] = videos.data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Таймлайн"
        subtitle="Локальный NLE для доказательств: сегменты, дорожки, рендер MP4 с SHA-256."
      />
      <Card title="Проекты">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <Label>Название</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Смена 12.12" />
          </div>
          <Button disabled={!name.trim() || create.isPending} onClick={() => create.mutate()}>
            Создать
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {(projects.data?.items ?? []).map((row) => (
            <Button
              key={row.id}
              size="sm"
              variant={selected === row.id ? "primary" : "outline"}
              onClick={() => setSelected(row.id)}
            >
              {row.name}
            </Button>
          ))}
        </div>
      </Card>

      {!selected ? (
        <Card className="p-4">
          <EmptyState title="Проект не выбран" hint="Создайте проект или выберите существующий." />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Сборка">
            <div className="space-y-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-56 flex-1">
                  <Label>Видео</Label>
                  <select
                    className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                    value={videoId}
                    onChange={(e) => setVideoId(e.target.value)}
                  >
                    <option value="">выберите</option>
                    {videoItems.map((video) => (
                      <option key={video.id} value={video.id}>
                        {video.filename}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="w-28">
                  <Label>С, мс</Label>
                  <Input value={inMs} onChange={(e) => setInMs(e.target.value)} />
                </div>
                <div className="w-28">
                  <Label>По, мс</Label>
                  <Input value={outMs} onChange={(e) => setOutMs(e.target.value)} />
                </div>
                <Button
                  variant="secondary"
                  disabled={!project.data?.tracks.length || !videoId || addItem.isPending}
                  onClick={() => addItem.mutate()}
                >
                  В таймлайн
                </Button>
              </div>
              {!project.data?.tracks.length ? (
                <Button size="sm" variant="outline" disabled={addTrack.isPending} onClick={() => addTrack.mutate()}>
                  Добавить видеодорожку
                </Button>
              ) : null}
              <div className="space-y-2">
                {items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between rounded-md border px-2 py-1.5 text-xs">
                    <span>
                      {item.source_kind} · {item.source_id.slice(0, 12)} · {item.in_ms}–{item.out_ms ?? "end"}
                    </span>
                    <div className="flex items-center gap-2">
                      <Badge tone="neutral">track {item.track_id.slice(-4)}</Badge>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={removeItem.isPending}
                        onClick={() => removeItem.mutate(item.id)}
                      >
                        ×
                      </Button>
                    </div>
                  </div>
                ))}
                {items.length === 0 ? <p className="text-sm text-muted-foreground">Сегментов пока нет.</p> : null}
              </div>
              <Button disabled={!items.length || render.isPending} onClick={() => render.mutate()}>
                Рендер
              </Button>
            </div>
          </Card>

          <Card title="Результат">
            {latest ? (
              <div className="space-y-2">
                <video
                  className="w-full rounded-md border bg-black"
                  controls
                  src={api.renderFileUrl(latest.id)}
                />
                <p className="break-all text-xs text-muted-foreground">
                  SHA-256: {latest.sha256 ?? "—"} · {latest.duration_ms ?? "—"} мс
                </p>
              </div>
            ) : (
              <EmptyState title="Рендера нет" hint="Соберите сегменты и нажмите «Рендер»." />
            )}
            {renders.filter((row) => row.status !== "done").length ? (
              <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                {renders
                  .filter((row) => row.status !== "done")
                  .map((row) => (
                    <div key={row.id}>
                      {row.status}: {row.error ?? "…"}
                    </div>
                  ))}
              </div>
            ) : null}
          </Card>
        </div>
      )}

      {projects.isError ? <ErrorBox message={(projects.error as Error).message} /> : null}
      {project.isError ? <ErrorBox message={(project.error as Error).message} /> : null}
    </div>
  );
}
