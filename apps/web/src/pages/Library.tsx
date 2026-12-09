import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Video } from "@/lib/api";
import { Badge, Button, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

function fmtMs(ms?: number | null) {
  if (ms == null) return "—";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function fmtBytes(n?: number | null) {
  if (n == null) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export default function LibraryPage() {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const videos = useQuery({ queryKey: ["videos"], queryFn: api.videos, refetchInterval: 3000 });

  const upload = useMutation({
    mutationFn: (file: File) => api.uploadVideo(file),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["videos"] });
      setErr(null);
    },
    onError: (e: Error) => setErr(e.message),
  });

  const analyze = useMutation({
    mutationFn: (id: string) => api.analyzeVideo(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["videos"] }),
    onError: (e: Error) => setErr(e.message),
  });

  const del = useMutation({
    mutationFn: (id: string) => api.deleteVideo(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["videos"] }),
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div>
      <PageHeader
        title="Video Library"
        subtitle="Загрузка и анализ записей (локально)"
        actions={
          <>
            <input
              ref={inputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) upload.mutate(f);
                e.target.value = "";
              }}
            />
            <Button variant="primary" disabled={upload.isPending} onClick={() => inputRef.current?.click()}>
              {upload.isPending ? "Загрузка…" : "Загрузить видео"}
            </Button>
          </>
        }
      />
      {(err || videos.isError) && (
        <div className="mb-3">
          <ErrorBox message={err || (videos.error as Error).message} />
        </div>
      )}

      {!videos.data?.items?.length ? (
        <div className="bg-white rounded-xl border border-black/5 shadow-sm">
          <EmptyState
            title="Записей пока нет"
            hint="Загрузите MP4/MOV. После импорта можно запустить анализ поз и открыть разметку."
          />
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-black/5 shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-ink-muted border-b border-black/5">
                <th className="px-4 py-3 font-semibold">Файл</th>
                <th className="px-4 py-3 font-semibold">Длительность</th>
                <th className="px-4 py-3 font-semibold">Размер</th>
                <th className="px-4 py-3 font-semibold">Статус</th>
                <th className="px-4 py-3 font-semibold">Действия</th>
              </tr>
            </thead>
            <tbody>
              {videos.data.items.map((v: Video) => (
                <tr key={v.id} className="border-b border-black/5 last:border-0">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 font-medium text-ink">
                      {v.filename}
                      {v.synthetic ? <Badge tone="warn">DEMO</Badge> : null}
                    </div>
                    <div className="text-[11px] text-ink-muted font-mono">{v.id}</div>
                  </td>
                  <td className="px-4 py-3 tabular-nums">{fmtMs(v.duration_ms)}</td>
                  <td className="px-4 py-3 tabular-nums">{fmtBytes(v.size_bytes)}</td>
                  <td className="px-4 py-3">
                    <Badge
                      tone={
                        v.status === "analyzed"
                          ? "ok"
                          : v.status === "analyzing"
                            ? "warn"
                            : v.status === "error"
                              ? "err"
                              : "neutral"
                      }
                    >
                      {v.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      <Link to={`/annotation?video=${v.id}`} className="text-brand text-sm hover:underline">
                        Разметка
                      </Link>
                      <Button
                        variant="secondary"
                        className="!py-1 !px-2 text-xs"
                        disabled={analyze.isPending || v.status === "analyzing"}
                        onClick={() => analyze.mutate(v.id)}
                      >
                        Анализ
                      </Button>
                      <Button
                        variant="ghost"
                        className="!py-1 !px-2 text-xs text-red-700"
                        onClick={() => {
                          if (confirm("Удалить видео?")) del.mutate(v.id);
                        }}
                      >
                        Удалить
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
