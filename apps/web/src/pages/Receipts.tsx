import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type ReceiptRow } from "@/lib/api";
import { Button, Card, EmptyState, ErrorBox, PageHeader } from "@/components/ui";

const EXAMPLE = `[
  { "external_id": "r-1001", "ts_utc": "2026-01-01T10:00:00Z", "total": 250, "currency": "RUB" }
]`;

function fmt(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("ru-RU");
}

export default function Receipts() {
  const qc = useQueryClient();
  const receipts = useQuery({ queryKey: ["receipts"], queryFn: () => api.receipts() });
  const [text, setText] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const importReceipts = useMutation({
    mutationFn: () => api.importReceipts(JSON.parse(text) as unknown),
    onSuccess: (data) => {
      setMessage(`Импортировано: ${data.imported}, пропущено дублей: ${data.skipped}`);
      setText("");
      qc.invalidateQueries({ queryKey: ["receipts"] });
    },
  });

  const items: ReceiptRow[] = receipts.data?.items ?? [];
  const error = importReceipts.error as Error | null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Чеки"
        subtitle="Импорт локального JSON из POS. Чеки хранятся на этой машине и не отправляются наружу."
      />
      {error ? <ErrorBox message={error.message} /> : null}
      {receipts.isError ? <ErrorBox message={(receipts.error as Error).message} /> : null}
      {message ? <p className="text-sm text-green-700">{message}</p> : null}

      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-medium">Импорт</h2>
        <p className="text-xs text-ink-muted">
          Формат: массив чеков или объект с полем receipts. Обязательны external_id, ts_utc, total.
        </p>
        <textarea
          className="min-h-40 w-full rounded-md border border-black/10 bg-white p-3 font-mono text-xs"
          placeholder={EXAMPLE}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="file"
            accept="application/json,.json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) setText(await file.text());
            }}
            className="text-xs"
          />
          <Button
            disabled={!text.trim() || importReceipts.isPending}
            onClick={() => importReceipts.mutate()}
          >
            Импортировать
          </Button>
        </div>
      </Card>

      <Card className="overflow-x-auto p-4">
        <h2 className="mb-3 text-sm font-medium">Импортированные чеки</h2>
        {items.length === 0 ? (
          <EmptyState title="Чеков пока нет" hint="Импортируйте JSON — данные появятся здесь." />
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="px-2 py-2">Время</th>
                <th className="px-2 py-2">Внешний ID</th>
                <th className="px-2 py-2">Сумма</th>
                <th className="px-2 py-2">Источник</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id} className="border-t border-black/5">
                  <td className="px-2 py-2">{fmt(r.ts_utc)}</td>
                  <td className="px-2 py-2 font-mono text-xs">{r.external_id}</td>
                  <td className="px-2 py-2">
                    {r.total.toFixed(2)} {r.currency}
                  </td>
                  <td className="px-2 py-2">{r.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
