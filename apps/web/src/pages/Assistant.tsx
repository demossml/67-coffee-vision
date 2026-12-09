import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api, type AssistantAnswer } from "@/lib/api";
import { Badge, Button, Card, EmptyState, ErrorBox, Metric, PageHeader } from "@/components/ui";

const SUGGESTIONS = [
  "Сколько напитков приготовили сегодня?",
  "Среднее время приготовления?",
  "Когда была пиковая нагрузка?",
  "Были ли долгие приготовления?",
  "Что требует внимания?",
  "Есть ли расхождения с POS?",
  "Что по зонам?",
  "Топ событий сегодня",
  "Сколько смен?",
  "Что изменилось по сравнению с прошлой неделей?",
];

const CONFIDENCE: Record<string, { label: string; tone: "ok" | "warn" | "err" }> = {
  high: { label: "высокая уверенность", tone: "ok" },
  medium: { label: "средняя уверенность", tone: "warn" },
  low: { label: "низкая уверенность", tone: "err" },
};

function AnswerCard({ data }: { data: AssistantAnswer }) {
  const conf = CONFIDENCE[data.confidence] ?? CONFIDENCE.low;
  return (
    <Card title="Ответ" className="md:col-span-2">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Badge tone={conf.tone}>{conf.label}</Badge>
        <span className="text-xs text-ink-muted">Период: {data.period.label}</span>
      </div>
      <p className="text-sm text-ink leading-relaxed">{data.answer}</p>

      {data.metrics.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 mt-4">
          {data.metrics.map((m) => (
            <Metric key={m.label} label={m.label} value={m.value} />
          ))}
        </div>
      )}

      {data.evidence.length > 0 && (
        <div className="mt-4">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-brand-dark mb-2">
            Основания
          </h4>
          <ul className="space-y-1.5">
            {data.evidence.map((e) => (
              <li key={`${e.kind}-${e.id}`} className="text-sm">
                {e.video_id ? (
                  <Link
                    className="text-brand hover:underline"
                    to={`/annotation?video=${encodeURIComponent(e.video_id)}&start=${
                      e.start_ms ?? 0
                    }&end=${e.end_ms ?? 0}`}
                  >
                    {e.label}
                  </Link>
                ) : (
                  <span>{e.label}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 rounded-lg bg-surface-muted p-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
          Ограничения
        </h4>
        <ul className="list-disc pl-4 space-y-1 text-xs text-ink-muted">
          {data.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

export default function Assistant() {
  const [question, setQuestion] = useState("");
  const ask = useMutation({ mutationFn: (q: string) => api.assistant(q) });

  const submit = (value?: string) => {
    const q = (value ?? question).trim();
    if (!q) return;
    setQuestion(q);
    ask.mutate(q);
  };

  return (
    <div>
      <PageHeader
        title="AI-помощник"
        subtitle="Локально и без облака: ответы только по сохранённым данным Coffee Vision"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card title="Вопрос" className="lg:col-span-1">
          <div className="space-y-3">
            <textarea
              className="w-full rounded-md border border-black/10 bg-white px-3 py-2 text-sm min-h-[88px] focus:border-brand focus:outline-none"
              placeholder="Например: сколько напитков приготовили сегодня?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <Button
              variant="primary"
              className="w-full"
              disabled={ask.isPending || !question.trim()}
              onClick={() => submit()}
            >
              {ask.isPending ? "Считаю…" : "Спросить"}
            </Button>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="text-left text-xs rounded-full border border-black/10 px-2.5 py-1 text-ink-muted hover:border-brand hover:text-brand"
                  onClick={() => submit(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-ink-muted mt-4 leading-relaxed">
            Помощник не использует языковую модель и не придумывает события: если данных нет,
            он сообщает об этом и показывает ограничения.
          </p>
        </Card>

        {ask.isError && (
          <div className="lg:col-span-2">
            <ErrorBox message={(ask.error as Error).message} />
          </div>
        )}

        {ask.data ? (
          <AnswerCard data={ask.data} />
        ) : !ask.isError ? (
          <Card title="Ответ" className="lg:col-span-2">
            <EmptyState
              title="Задайте вопрос о работе кофейни"
              hint="Ответ будет построен на видео, разметке, событиях и заданиях из локальной базы. Фиктивных данных нет."
            />
          </Card>
        ) : null}
      </div>
    </div>
  );
}
