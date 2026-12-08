import { EmptyState, PageHeader } from "@/components/ui";

export default function Evaluation() {
  return (
    <div>
      <PageHeader title="Evaluation" subtitle="Метрики, confusion matrix, сравнение версий" />
      <div className="bg-white rounded-xl border border-black/5 shadow-sm">
        <EmptyState
          title="Оценка моделей ещё не доступна"
          hint="Сначала нужны датасет и хотя бы один эксперимент (Этап 5)."
        />
      </div>
    </div>
  );
}
