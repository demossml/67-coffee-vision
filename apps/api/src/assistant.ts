/** Локальный детерминированный помощник: отвечает только по данным SQLite. */
import type { Db, Row } from "./db.js";

export type Confidence = "high" | "medium" | "low";

export interface AssistantMetric {
  label: string;
  value: string | number;
}

export interface AssistantEvidence {
  kind: string;
  id: string;
  label: string;
  video_id?: string;
  start_ms?: number;
  end_ms?: number;
}

export interface AssistantAnswer {
  intent: string;
  answer: string;
  period: { from: string; to: string; label: string };
  metrics: AssistantMetric[];
  evidence: AssistantEvidence[];
  confidence: Confidence;
  limitations: string[];
}

const DRINK_CLASSES = ["drink_preparation", "espresso_machine"] as const;
const LONG_PREP_MS = 120_000;

function dayStart(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function parsePeriod(question: string): { from: Date; to: Date; label: string } {
  const now = new Date();
  const q = question.toLowerCase();
  if (q.includes("вчера")) {
    const from = dayStart(new Date(now.getTime() - 86_400_000));
    const to = new Date(dayStart(now).getTime() - 1);
    return { from, to, label: "вчера" };
  }
  if (q.includes("недел") || q.includes("7 дней")) {
    return { from: new Date(now.getTime() - 7 * 86_400_000), to: now, label: "последние 7 дней" };
  }
  if (q.includes("месяц") || q.includes("30 дней")) {
    return { from: new Date(now.getTime() - 30 * 86_400_000), to: now, label: "последние 30 дней" };
  }
  return { from: dayStart(now), to: now, label: "сегодня" };
}

function inPeriod(iso: unknown, from: Date, to: Date): boolean {
  if (typeof iso !== "string") return false;
  const t = Date.parse(iso);
  return Number.isFinite(t) && t >= from.getTime() && t <= to.getTime();
}

function avg(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

function fmtDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)} мин ${s % 60} с` : `${s} с`;
}

export function answerQuestion(db: Db, question: string): AssistantAnswer {
  const q = question.trim().toLowerCase();
  const period = parsePeriod(question);
  const classes = db.listClasses();
  const classById = new Map(classes.map((c) => [c.id as string, c]));
  const drinkClassIds = new Set(
    classes.filter((c) => DRINK_CLASSES.includes(c.key as never)).map((c) => c.id as string),
  );
  const annotations = db.listAnnotations();
  const videos = db.listVideos();
  const videoById = new Map(videos.map((v) => [v.id as string, v]));
  const events = db.listEvents();
  const jobs = db.listJobs();
  const experiments = db.listExperiments();

  const periodAnnotations = annotations.filter((a) => inPeriod(a.created_at, period.from, period.to));
  const drinkAnns = periodAnnotations.filter((a) => drinkClassIds.has(a.class_id as string));

  const evidenceFor = (rows: Row[], limit = 8): AssistantEvidence[] =>
    rows.slice(0, limit).map((a) => {
      const video = videoById.get(a.video_id as string);
      const cls = classById.get(a.class_id as string);
      return {
        kind: "annotation",
        id: a.id as string,
        label: `${video?.filename ?? "видео"} · ${cls?.name_ru ?? a.class_id} · ${fmtDuration(
          Number(a.end_ms) - Number(a.start_ms),
        )}`,
        video_id: a.video_id as string,
        start_ms: Number(a.start_ms),
        end_ms: Number(a.end_ms),
      };
    });

  const baseLimitations = [
    "Ответ построен по локальной базе Coffee Vision, без внешних сервисов.",
    "Чеки учитываются только если импортированы; сверка по времени не является фискальным доказательством.",
  ];

  // --- внимание / проблемы ---
  if (/(вниман|проблем|ошибк|сбо|не работает)/.test(q)) {
    const staleFrom = Date.now() - 10 * 60 * 1000;
    const issues: string[] = [];
    if (db.listVideos().some((v) => v.status === "error")) issues.push("есть видео со статусом error");
    if (videos.some((v) => v.status === "analyzing" && Date.parse(v.imported_at as string) < staleFrom)) {
      issues.push("есть зависшие задания анализа видео");
    }
    const failedJobs = jobs.filter((j) => j.status === "error");
    if (failedJobs.length) issues.push(`заданий с ошибкой: ${failedJobs.length}`);
    const failedExp = experiments.filter((e) => e.status === "error");
    if (failedExp.length) issues.push(`экспериментов с ошибкой: ${failedExp.length}`);
    return {
      intent: "attention",
      answer:
        issues.length === 0
          ? "По доступным данным проблем не обнаружено: ошибок заданий и экспериментов нет."
          : `Требует внимания: ${issues.join("; ")}.`,
      period: { from: period.from.toISOString(), to: period.to.toISOString(), label: period.label },
      metrics: [
        { label: "Заданий с ошибкой", value: failedJobs.length },
        { label: "Экспериментов с ошибкой", value: failedExp.length },
      ],
      evidence: failedJobs.slice(0, 5).map((j) => ({
        kind: "job",
        id: j.id as string,
        label: `${j.kind}: ${j.message ?? "ошибка"}`,
      })),
      confidence: "high",
      limitations: [
        "Состояние камеры проверяется по последнему статусу воркера, а не отдельным health-check.",
        ...baseLimitations,
      ],
    };
  }

  // --- POS / сверка ---
  if (/(pos|чек|касс|расхожден|оплат|сверк)/.test(q)) {
    const receipts = db.listReceipts(1000).filter((r) => inPeriod(r.ts_utc, period.from, period.to));
    const receiptIds = new Set(receipts.map((r) => r.id as string));
    const recon = db
      .listReconciliations()
      .filter((r) => receiptIds.has(r.receipt_id as string));
    const byStatus = recon.reduce<Record<string, number>>((acc, r) => {
      const status = String(r.status);
      acc[status] = (acc[status] ?? 0) + 1;
      return acc;
    }, {});
    const total = receipts.reduce((sum, r) => sum + Number(r.total ?? 0), 0);
    const needsReview = (byStatus.uncertain ?? 0) + (byStatus.unmatched ?? 0);
    const evidence: AssistantEvidence[] = recon
      .filter((r) => r.status === "uncertain" || r.status === "unmatched")
      .slice(0, 8)
      .map((r) => ({
        kind: "reconciliation",
        id: String(r.id),
        label: `чек ${r.external_id ?? r.receipt_id}: ${r.status} (${r.reason ?? "без основания"})`,
      }));

    return {
      intent: "pos",
      answer:
        receipts.length === 0
          ? `За период «${period.label}» импортированных чеков нет. Загрузите JSON на экране «Чеки».`
          : `За период «${period.label}» импортировано чеков: ${receipts.length} на сумму ${total.toFixed(
              2,
            )}. Сопоставлено: ${byStatus.matched ?? 0}, подтверждено: ${
              byStatus.confirmed ?? 0
            }, отклонено: ${byStatus.rejected ?? 0}, требует решения: ${needsReview}.`,
      period: { from: period.from.toISOString(), to: period.to.toISOString(), label: period.label },
      metrics: [
        { label: "Чеков", value: receipts.length },
        { label: "Сумма", value: total.toFixed(2) },
        { label: "Сопоставлено", value: byStatus.matched ?? 0 },
        { label: "Требует решения", value: needsReview },
      ],
      evidence,
      confidence: receipts.length === 0 ? "low" : "medium",
      limitations: [
        "Сверка чек↔событие выполняется правилом по времени, а не по данным фискального регистратора.",
        "Статус «сопоставлено» не доказывает оплату и не является обвинением.",
        ...baseLimitations,
      ],
    };
  }

  // --- зоны ---
  if (/зон/.test(q)) {
    const zones = db.listZones();
    const periodEvents = events.filter((e) => inPeriod(e.ts_utc, period.from, period.to));
    const counts = new Map<string, number>();
    for (const event of periodEvents) {
      try {
        const payload = JSON.parse(String(event.payload_json ?? "{}")) as { zone_id?: string };
        if (payload.zone_id) counts.set(payload.zone_id, (counts.get(payload.zone_id) ?? 0) + 1);
      } catch {
        /* payload не JSON — пропускаем */
      }
    }
    const top = zones
      .map((z) => ({ zone: z, count: counts.get(String(z.id)) ?? 0 }))
      .sort((a, b) => b.count - a.count);
    return {
      intent: "zones",
      answer:
        zones.length === 0
          ? "Зоны не настроены. Нарисуйте полигоны на экране «Зоны»."
          : `Настроено зон: ${zones.length}. За период «${period.label}» больше всего событий: ${top
              .slice(0, 3)
              .map((t) => `${t.zone.name} — ${t.count}`)
              .join(", ")}.`,
      period: { from: period.from.toISOString(), to: period.to.toISOString(), label: period.label },
      metrics: top.slice(0, 5).map((t) => ({ label: String(t.zone.name), value: t.count })),
      evidence: top
        .filter((t) => t.count > 0)
        .slice(0, 5)
        .map((t) => ({ kind: "zone", id: String(t.zone.id), label: `${t.zone.name}: ${t.count} событий` })),
      confidence: zones.length ? "medium" : "low",
      limitations: [
        "Считаются события зон, а не подтверждённые рабочие операции.",
        "Зона определяется по центру таза, при перекрытии возможны пропуски.",
        ...baseLimitations,
      ],
    };
  }

  // --- смены ---
  if (/смен/.test(q)) {
    const shifts = db.listShifts().slice(0, 10);
    const totalMinutes = shifts.reduce((sum, shift) => {
      const start = Date.parse(String(shift.started_at));
      const end = shift.ended_at ? Date.parse(String(shift.ended_at)) : Date.now();
      return sum + (Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, end - start) / 60000 : 0);
    }, 0);
    return {
      intent: "shifts",
      answer:
        shifts.length === 0
          ? "Смены не заведены. Откройте смену на экране «Смены»."
          : `Последних смен: ${shifts.length}. Суммарная длительность: ${Math.round(
              totalMinutes,
            )} мин. Открытая смена: ${shifts.some((s) => !s.ended_at) ? "да" : "нет"}.`,
      period: { from: period.from.toISOString(), to: period.to.toISOString(), label: period.label },
      metrics: shifts.slice(0, 5).map((s) => ({
        label: String(s.started_at).slice(0, 10),
        value: s.ended_at ? "закрыта" : "открыта",
      })),
      evidence: shifts.slice(0, 5).map((s) => ({
        kind: "shift",
        id: String(s.id),
        label: `${s.started_at} → ${s.ended_at ?? "сейчас"}`,
      })),
      confidence: "medium",
      limitations: ["Смены ведутся вручную или из POS; автоматическое определение смены по видео не делается.", ...baseLimitations],
    };
  }

  // --- топ событий ---
  if (/(топ|событ|чаще)/.test(q)) {
    const periodEvents = events.filter((e) => inPeriod(e.ts_utc, period.from, period.to));
    const byType = periodEvents.reduce<Record<string, number>>((acc, event) => {
      const type = String(event.type);
      acc[type] = (acc[type] ?? 0) + 1;
      return acc;
    }, {});
    const ranked = Object.entries(byType).sort((a, b) => b[1] - a[1]);
    return {
      intent: "top_events",
      answer:
        ranked.length === 0
          ? `За период «${period.label}» событий нет.`
          : `За период «${period.label}» событий: ${periodEvents.length}. Чаще всего: ${ranked
              .slice(0, 3)
              .map(([type, count]) => `${type} — ${count}`)
              .join(", ")}.`,
      period: { from: period.from.toISOString(), to: period.to.toISOString(), label: period.label },
      metrics: ranked.slice(0, 5).map(([type, count]) => ({ label: type, value: count })),
      evidence: [],
      confidence: ranked.length ? "medium" : "low",
      limitations: [
        "События создаются правилами зон и требуют проверки человеком.",
        ...baseLimitations,
      ],
    };
  }

  // --- динамика: последние 7 дней vs предыдущие 7 ---
  if (/(изменен|динамик|прошл|сравн)/.test(q)) {
    const now = Date.now();
    const curFrom = now - 7 * 86_400_000;
    const prevFrom = now - 14 * 86_400_000;
    const cur = annotations.filter((a) => {
      const t = Date.parse(a.created_at as string);
      return t >= curFrom && t <= now;
    }).length;
    const prev = annotations.filter((a) => {
      const t = Date.parse(a.created_at as string);
      return t >= prevFrom && t < curFrom;
    }).length;
    const delta = cur - prev;
    return {
      intent: "trend",
      answer: `За последние 7 дней размечено ${cur} интервалов, за предыдущие 7 — ${prev} (${
        delta >= 0 ? "+" : ""
      }${delta}).`,
      period: { from: new Date(curFrom).toISOString(), to: new Date(now).toISOString(), label: "7 дней vs 7 дней" },
      metrics: [
        { label: "Сейчас (7 дней)", value: cur },
        { label: "Предыдущие 7 дней", value: prev },
        { label: "Изменение", value: delta },
      ],
      evidence: [],
      confidence: "medium",
      limitations: [
        "Считаются созданные вручную аннотации, а не автоматические события.",
        "Дата создания аннотации может отличаться от даты записи.",
        ...baseLimitations,
      ],
    };
  }

  // --- среднее время приготовления ---
  if (/(средн|в среднем)/.test(q) && /(готов|приготов|напит)/.test(q)) {
    const durations = drinkAnns.map((a) => Number(a.end_ms) - Number(a.start_ms));
    return {
      intent: "avg_prep",
      answer:
        durations.length === 0
          ? `За период «${period.label}» нет размеченных интервалов приготовления.`
          : `Средняя длительность размеченного интервала приготовления: ${fmtDuration(
              avg(durations),
            )} (по ${durations.length} интервалам).`,
      period: { from: period.from.toISOString(), to: period.to.toISOString(), label: period.label },
      metrics: [
        { label: "Интервалов", value: durations.length },
        { label: "Среднее", value: durations.length ? fmtDuration(avg(durations)) : "—" },
        { label: "Максимум", value: durations.length ? fmtDuration(Math.max(...durations)) : "—" },
      ],
      evidence: evidenceFor(drinkAnns),
      confidence: durations.length ? "medium" : "low",
      limitations: [
        "Учитываются только классы «Приготовление напитка» и «Работа с кофемашиной».",
        "Границы интервалов заданы человеком или моделью разметки, а не POS.",
        ...baseLimitations,
      ],
    };
  }

  // --- пиковая нагрузка ---
  if (/(пик|нагруз|час|когда)/.test(q)) {
    const byHour = new Map<number, number>();
    for (const a of drinkAnns) {
      const h = new Date(a.created_at as string).getHours();
      byHour.set(h, (byHour.get(h) ?? 0) + 1);
    }
    const ranked = [...byHour.entries()].sort((a, b) => b[1] - a[1]);
    return {
      intent: "peak",
      answer:
        ranked.length === 0
          ? `За период «${period.label}» нет размеченных операций, поэтому пик нагрузки не определить.`
          : `Пик по разметке: ${String(ranked[0][0]).padStart(2, "0")}:00–${String(
              ranked[0][0],
            ).padStart(2, "0")}:59, ${ranked[0][1]} интервалов.`,
      period: { from: period.from.toISOString(), to: period.to.toISOString(), label: period.label },
      metrics: ranked.map(([h, n]) => ({ label: `${String(h).padStart(2, "0")}:00`, value: n })),
      evidence: evidenceFor(drinkAnns),
      confidence: ranked.length ? "low" : "low",
      limitations: [
        "Час считается по времени создания аннотации, а не по реальному времени записи.",
        "Нет данных POS для проверки фактической нагрузки.",
        ...baseLimitations,
      ],
    };
  }

  // --- долгие приготовления / ожидание ---
  if (/(ожидан|долг|медлен)/.test(q)) {
    const longOnes = drinkAnns.filter(
      (a) => Number(a.end_ms) - Number(a.start_ms) > LONG_PREP_MS,
    );
    return {
      intent: "long_prep",
      answer:
        longOnes.length === 0
          ? `Интервалов приготовления длиннее ${fmtDuration(LONG_PREP_MS)} за период «${period.label}» нет.`
          : `Найдено ${longOnes.length} интервалов длиннее ${fmtDuration(
              LONG_PREP_MS,
            )} (максимум ${fmtDuration(
              Math.max(...longOnes.map((a) => Number(a.end_ms) - Number(a.start_ms))),
            )}).`,
      period: { from: period.from.toISOString(), to: period.to.toISOString(), label: period.label },
      metrics: [
        { label: `Интервалов > ${fmtDuration(LONG_PREP_MS)}`, value: longOnes.length },
      ],
      evidence: evidenceFor(longOnes),
      confidence: "medium",
      limitations: [
        "Порог задан условно (2 минуты) и не является нормативом кофейни.",
        "Нет данных POS: фактическое ожидание гостя не измеряется.",
        ...baseLimitations,
      ],
    };
  }

  // --- количество приготовлений ---
  if (/(сколько|количеств|приготов|напит)/.test(q)) {
    return {
      intent: "prep_count",
      answer:
        drinkAnns.length === 0
          ? `За период «${period.label}» нет размеченных операций приготовления.`
          : `За период «${period.label}» размечено ${drinkAnns.length} операций приготовления (классы «Приготовление напитка» и «Работа с кофемашиной»).`,
      period: { from: period.from.toISOString(), to: period.to.toISOString(), label: period.label },
      metrics: [
        { label: "Операций", value: drinkAnns.length },
        { label: "Всего аннотаций", value: periodAnnotations.length },
      ],
      evidence: evidenceFor(drinkAnns),
      confidence: "medium",
      limitations: [
        "Это размеченные интервалы, а не подтверждённые чеки: возможны пропуски и лишние метки.",
        "Одна операция может содержать несколько напитков.",
        ...baseLimitations,
      ],
    };
  }

  // --- fallback ---
  return {
    intent: "unknown",
    answer:
      "Не удалось сопоставить вопрос с сохранёнными данными. Доступны вопросы о количестве и длительности размеченных операций, пиках, долгих интервалах, проблемах и расхождениях с POS.",
    period: { from: period.from.toISOString(), to: period.to.toISOString(), label: period.label },
    metrics: [],
    evidence: [],
    confidence: "low",
    limitations: ["Помощник не использует языковую модель и не додумывает ответ.", ...baseLimitations],
  };
}
