import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card, EmptyState, Metric, PageHeader } from "@/components/ui";

export default function Analytics() {
  const q = useQuery({ queryKey: ["analytics"], queryFn: api.analytics, refetchInterval: 5000 });
  return (
    <div>
      <PageHeader title="Analytics" subtitle="Локальные счётчики. Без облака и без фиктивных графиков." />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card title="Сводка">
          {q.data ? (
            <>
              <Metric label="Видео" value={q.data.videos} />
              <Metric label="Аннотации" value={q.data.annotations} />
              <Metric label="События" value={q.data.events} />
              {q.data.message && <p className="text-xs text-ink-muted mt-3">{q.data.message}</p>}
            </>
          ) : (
            <EmptyState title="Нет данных" />
          )}
        </Card>
        <Card title="POS">
          <EmptyState
            title="Импорт чеков"
            hint="Подготовлен API-каркас. Подключите тестовый JSON/CSV кассы, когда будете готовы."
          />
        </Card>
        <Card title="Зоны камер">
          <EmptyState
            title="Редактор зон"
            hint="PUT /api/v1/zones принимает polygon. UI-редактор можно расширить поверх Live."
          />
        </Card>
      </div>
    </div>
  );
}
