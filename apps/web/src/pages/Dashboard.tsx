import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Badge, Card, EmptyState, ErrorBox, Metric, PageHeader } from "@/components/ui";
import { Link } from "react-router-dom";

export default function Dashboard() {
  const system = useQuery({ queryKey: ["system"], queryFn: api.system, refetchInterval: 2000 });
  const sources = useQuery({ queryKey: ["sources"], queryFn: api.sources, refetchInterval: 3000 });
  const models = useQuery({ queryKey: ["models"], queryFn: api.models });
  const videos = useQuery({ queryKey: ["videos"], queryFn: api.videos });
  const analytics = useQuery({ queryKey: ["analytics"], queryFn: api.analytics });
  const experiments = useQuery({ queryKey: ["experiments"], queryFn: api.experiments });

  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Локальный Vision Engine · без Cloudflare" />
      {system.isError && <ErrorBox message={(system.error as Error).message} />}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <Card title="Vision Engine">
          {system.isLoading ? (
            <p className="text-sm text-ink-muted">Загрузка…</p>
          ) : system.data ? (
            <>
              <Metric label="Статус камеры" value={system.data.camera_status} />
              <Metric label="Модель" value={system.data.model_status} />
              <Metric label="Работает" value={system.data.running ? "да" : "нет"} />
              <Metric label="Людей в кадре" value={system.data.people} />
              <Metric label="FPS источника" value={system.data.src_fps} />
              <Metric label="FPS анализа" value={system.data.proc_fps} />
              <Metric label="Инференс, мс" value={system.data.inference_ms} />
              <Metric label="RSS, МБ" value={system.data.memory_mb} />
              <Metric label="Load avg" value={system.data.load} />
            </>
          ) : (
            <EmptyState title="Engine недоступен" hint="Запустите ./scripts/run.sh" />
          )}
        </Card>

        <Card title="Источники">
          {sources.data?.length ? (
            <ul className="space-y-2">
              {sources.data.map((s) => (
                <li key={s.id} className="flex items-center justify-between text-sm">
                  <span>{s.name}</span>
                  <Badge tone={s.status === "connected" ? "ok" : "neutral"}>{s.status}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Нет источников" />
          )}
          <Link to="/live" className="text-sm text-brand mt-3 inline-block hover:underline">
            Открыть Live →
          </Link>
        </Card>

        <Card title="Модели">
          {models.data?.items?.length ? (
            <ul className="space-y-2">
              {models.data.items.map((m: any) => (
                <li key={m.id} className="text-sm">
                  <div className="font-medium">{m.name}</div>
                  <div className="text-ink-muted text-xs">
                    {m.task} · v{m.version} · {m.status}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Нет моделей" />
          )}
        </Card>

        <Card title="Записи и разметка">
          <Metric label="Видео" value={analytics.data?.videos ?? videos.data?.total ?? 0} />
          <Metric label="Аннотации" value={analytics.data?.annotations ?? 0} />
          <Link to="/library" className="text-sm text-brand mt-3 inline-block hover:underline">
            Библиотека →
          </Link>
        </Card>

        <Card title="Обучение">
          <Metric label="Эксперименты" value={experiments.data?.total ?? 0} />
          <Link to="/training" className="text-sm text-brand mt-3 inline-block hover:underline">
            Training →
          </Link>
        </Card>

        <Card title="Режим">
          <Metric label="Развёртывание" value="локальный компьютер" />
          <Metric label="MetaStore" value="SQLite (data/studio.db)" />
          <Metric label="BlobStore" value="диск data/" />
          <p className="text-xs text-ink-muted mt-2">Cloudflare не используется.</p>
        </Card>
      </div>
    </div>
  );
}
