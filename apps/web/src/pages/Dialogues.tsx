import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { api, type AudioSessionRow } from "@/lib/api";
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

function fmt(ms: number | null | undefined) {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("ru-RU");
}

function dur(ms: number | null | undefined) {
  if (!ms) return "—";
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)} мин ${s % 60} с` : `${s} с`;
}

export default function Dialogues() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const sessions = useQuery({
    queryKey: ["audio-sessions"],
    queryFn: api.audioSessions,
    refetchInterval: 5000,
  });
  const status = useQuery({ queryKey: ["audio-status"], queryFn: api.audioStatus, refetchInterval: 5000 });
  const transcript = useQuery({
    queryKey: ["transcript", selected],
    queryFn: () => api.transcript(selected!),
    enabled: Boolean(selected),
  });
  const trigger = useMutation({
    mutationFn: () => api.triggerAudio(1),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["audio-sessions"] });
      toast.success("Запись запущена");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const transcribe = useMutation({
    mutationFn: (id: string) => api.transcribeAudio(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["transcript", selected] });
      toast.success("Транскрипция поставлена в очередь");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const items: AudioSessionRow[] = sessions.data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Диалоги"
        subtitle="Запись по триггеру зоны, локальный ASR, таймкоды и разбор разговора."
        actions={
          <Button disabled={trigger.isPending || !status.data?.enabled} onClick={() => trigger.mutate()}>
            Записать сейчас
          </Button>
        }
      />
      {status.data ? (
        <p className="text-xs text-muted-foreground">
          аудио: {status.data.enabled ? "включено" : "выключено"} · воркер:{" "}
          {status.data.running ? "работает" : "остановлен"}
          {status.data.error ? ` · ошибка: ${status.data.error}` : ""}
        </p>
      ) : null}
      {sessions.isError ? <ErrorBox message={(sessions.error as Error).message} /> : null}

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Сессии">
          {items.length === 0 ? (
            <EmptyState title="Записей нет" hint="Включите AUDIO_ENABLED и задайте зону с purpose counter/service." />
          ) : (
            <div className="space-y-2">
              {items.map((session) => (
                <button
                  key={session.id}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm ${
                    selected === session.id ? "border-primary bg-accent" : ""
                  }`}
                  onClick={() => setSelected(session.id)}
                >
                  <div>
                    <div className="font-medium">{fmt(session.t0_wall_ms)}</div>
                    <div className="text-xs text-muted-foreground">
                      {dur(session.duration_ms)} · камера {session.camera_id ?? "—"} · зона {session.zone_id ?? "—"}
                    </div>
                  </div>
                  <Badge tone={session.status === "ready" ? "ok" : "warn"}>{session.status}</Badge>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card title="Транскрипт">
          {!selected ? (
            <EmptyState title="Выберите сессию" hint="После закрытия сессии ASR запускается автоматически." />
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={transcribe.isPending}
                  onClick={() => transcribe.mutate(selected)}
                >
                  Распознать
                </Button>
                <Badge tone={transcript.data?.transcript ? "ok" : "warn"}>
                  {transcript.data?.transcript ? "есть текст" : "нет текста"}
                </Badge>
              </div>
              {transcript.data?.dialogue ? (
                <p className="rounded-md border p-2 text-xs">{transcript.data.dialogue.summary}</p>
              ) : null}
              {transcript.data?.segments?.length ? (
                <div className="space-y-2">
                  {transcript.data.segments.map((segment) => (
                    <div key={segment.id} className="rounded-md border px-2 py-1.5 text-sm">
                      <div className="text-[11px] text-muted-foreground">
                        {dur(segment.start_ms)} · {segment.speaker ?? "speaker"}
                      </div>
                      <div>{segment.text}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Текста пока нет.</p>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
