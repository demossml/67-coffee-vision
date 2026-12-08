import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "@/lib/api";
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

function msToClock(ms: number) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  const frac = Math.floor((ms % 1000) / 10);
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}.${String(frac).padStart(2, "0")}`;
}

export default function Annotation() {
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const videos = useQuery({ queryKey: ["videos"], queryFn: api.videos });
  const classes = useQuery({ queryKey: ["classes"], queryFn: api.classes });

  const [videoId, setVideoId] = useState(params.get("video") || "");
  const [startMs, setStartMs] = useState(() => Number(params.get("start")) || 80000);
  const [endMs, setEndMs] = useState(() => Number(params.get("end")) || 95000);
  const [classId, setClassId] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [rate, setRate] = useState(1);

  const anns = useQuery({
    queryKey: ["annotations", videoId],
    queryFn: () => api.annotations(videoId),
    enabled: !!videoId,
  });

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate, videoId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /input|textarea|select/i.test(target.tagName)) return;
      const video = videoRef.current;
      if (!video) return;
      if (event.key === "ArrowRight") video.currentTime = Math.min(video.duration || 0, video.currentTime + 1 / 30);
      else if (event.key === "ArrowLeft") video.currentTime = Math.max(0, video.currentTime - 1 / 30);
      else if (event.key.toLowerCase() === "l") video.currentTime = Math.min(video.duration || 0, video.currentTime + 5);
      else if (event.key.toLowerCase() === "j") video.currentTime = Math.max(0, video.currentTime - 5);
      else if (event.key === " ") {
        event.preventDefault();
        if (video.paused) void video.play();
        else video.pause();
      } else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const selectedVideo = useMemo(
    () => videos.data?.items?.find((v) => v.id === videoId),
    [videos.data, videoId]
  );

  const create = useMutation({
    mutationFn: () =>
      api.createAnnotation(videoId, {
        video_id: videoId,
        class_id: classId,
        start_ms: startMs,
        end_ms: endMs,
        source: "manual",
        status: "confirmed",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["annotations", videoId] });
      setErr(null);
    },
    onError: (e: Error) => setErr(e.message),
  });

  const del = useMutation({
    mutationFn: (id: string) => api.deleteAnnotation(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["annotations", videoId] }),
  });

  // default class
  if (!classId && classes.data?.length) {
    // set on first render via effect would be better; simple fallback in UI
  }

  return (
    <div>
      <PageHeader
        title="Annotation Studio"
        subtitle="Интервалы действий на записи (локально)"
      />
      {err && (
        <div className="mb-3">
          <ErrorBox message={err} />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-3">
          <Card title="Видео">
            <select
              className="w-full border border-black/10 rounded-md px-3 py-2 text-sm mb-3"
              value={videoId}
              onChange={(e) => setVideoId(e.target.value)}
            >
              <option value="">— выберите запись —</option>
              {(videos.data?.items || []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.filename} ({v.status})
                </option>
              ))}
            </select>

            {!videoId ? (
              <EmptyState
                title="Нет выбранного видео"
                hint="Загрузите файл в Библиотеке, затем выберите его здесь."
              />
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <label className="flex items-center gap-1">
                    Скорость
                    <select
                      className="rounded border border-black/10 bg-white px-2 py-1"
                      value={rate}
                      onChange={(e) => setRate(Number(e.target.value))}
                    >
                      {[0.5, 1, 1.5, 2].map((value) => (
                        <option key={value} value={value}>
                          {value}×
                        </option>
                      ))}
                    </select>
                  </label>
                  <span>← → кадр · J/L ±5 с · пробел пауза</span>
                </div>
                <div className="bg-black rounded-lg overflow-hidden aspect-video">
                  <video
                    key={videoId}
                    ref={videoRef}
                    src={api.videoFileUrl(videoId)}
                    controls
                    className="w-full h-full"
                    onLoadedMetadata={(e) => {
                      e.currentTarget.playbackRate = rate;
                    }}
                  />
                </div>
              </div>
            )}
            {selectedVideo && (
              <p className="text-xs text-ink-muted mt-2">
                Длительность: {selectedVideo.duration_ms != null ? msToClock(selectedVideo.duration_ms) : "—"} ·{" "}
                {selectedVideo.width}×{selectedVideo.height} · статус {selectedVideo.status}
              </p>
            )}
          </Card>

          <Card title="Новая аннотация">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <label className="block">
                <span className="text-ink-muted text-xs">start_ms</span>
                <input
                  type="number"
                  className="w-full border border-black/10 rounded-md px-3 py-2 mt-1"
                  value={startMs}
                  onChange={(e) => setStartMs(Number(e.target.value))}
                />
                <span className="text-[11px] text-ink-muted">{msToClock(startMs)}</span>
              </label>
              <label className="block">
                <span className="text-ink-muted text-xs">end_ms</span>
                <input
                  type="number"
                  className="w-full border border-black/10 rounded-md px-3 py-2 mt-1"
                  value={endMs}
                  onChange={(e) => setEndMs(Number(e.target.value))}
                />
                <span className="text-[11px] text-ink-muted">{msToClock(endMs)}</span>
              </label>
              <label className="block sm:col-span-2">
                <span className="text-ink-muted text-xs">Класс действия</span>
                <select
                  className="w-full border border-black/10 rounded-md px-3 py-2 mt-1"
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                >
                  <option value="">— выберите —</option>
                  {(classes.data || []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_ru}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-3">
              <Button
                variant="primary"
                disabled={!videoId || !classId || create.isPending || endMs <= startMs}
                onClick={() => create.mutate()}
              >
                Сохранить интервал
              </Button>
              <span className="text-xs text-ink-muted ml-3">
                Пример: 00:01:20–00:01:35 → start 80000, end 95000
              </span>
            </div>
          </Card>
        </div>

        <div className="space-y-3">
          <Card title="Классы">
            <ul className="space-y-1.5 max-h-48 overflow-auto">
              {(classes.data || []).map((c) => (
                <li key={c.id} className="flex items-center gap-2 text-sm">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.color }} />
                  {c.name_ru}
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Аннотации записи">
            {!videoId ? (
              <EmptyState title="Выберите видео" />
            ) : !anns.data?.items?.length ? (
              <EmptyState title="Разметки нет" hint="Создайте первый интервал слева." />
            ) : (
              <ul className="space-y-2 max-h-80 overflow-auto">
                {anns.data.items.map((a) => {
                  const cls = classes.data?.find((c) => c.id === a.class_id);
                  return (
                    <li key={a.id} className="text-sm border-b border-black/5 pb-2">
                      <div className="flex justify-between gap-2">
                        <span className="font-medium">{cls?.name_ru || a.class_id}</span>
                        <Badge tone="ok">{a.status}</Badge>
                      </div>
                      <div className="text-xs text-ink-muted tabular-nums">
                        {msToClock(a.start_ms)} – {msToClock(a.end_ms)}
                      </div>
                      <button
                        type="button"
                        className="text-xs text-red-700 mt-1 hover:underline"
                        onClick={() => del.mutate(a.id)}
                      >
                        Удалить
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
