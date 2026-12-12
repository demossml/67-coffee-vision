/** Детерминированный разбор диалога: метрики и цитаты без LLM. */
export interface DialogueSegment {
  start_ms: number;
  end_ms: number;
  text: string;
  speaker?: string | null;
  confidence?: number | null;
}

export interface DialogueAnalysis {
  summary: string;
  metrics: {
    turns: number;
    duration_ms: number;
    questions: number;
    greeting: boolean;
    upsell: boolean;
    conflict: boolean;
    speakers: string[];
  };
  evidence: Array<{ start_ms: number; end_ms: number; text: string; speaker?: string | null }>;
}

const GREETING = /(здравств|добрый|привет|добро пожаловать|что будете|слушаю)/i;
const UPSELL = /(добав|десерт|ещё|еще|соус|сироп|больш|комбо|рекоменд)/i;
const CONFLICT = /(жалоб|верните|не так|ошиб|долго|хам|груб|претенз)/i;

export function analyzeDialogue(segments: DialogueSegment[]): DialogueAnalysis {
  const text = segments.map((segment) => segment.text).join(" ");
  const speakers = [...new Set(segments.map((segment) => segment.speaker).filter(Boolean))] as string[];
  const questions = (text.match(/\?/g) ?? []).length;
  const greeting = GREETING.test(text);
  const upsell = UPSELL.test(text);
  const conflict = CONFLICT.test(text);
  const duration = segments.length > 0
    ? Math.max(...segments.map((segment) => segment.end_ms)) - Math.min(...segments.map((segment) => segment.start_ms))
    : 0;
  const summary = [
    `Реплик: ${segments.length}.`,
    `Вопросов: ${questions}.`,
    greeting ? "Приветствие есть." : "Приветствие не найдено.",
    upsell ? "Есть признаки допродажи." : "Допродажа не найдена.",
    conflict ? "Есть признаки конфликта." : "Конфликт не найден.",
  ].join(" ");
  return {
    summary,
    metrics: {
      turns: segments.length,
      duration_ms: duration,
      questions,
      greeting,
      upsell,
      conflict,
      speakers,
    },
    evidence: segments.slice(0, 8).map((segment) => ({
      start_ms: segment.start_ms,
      end_ms: segment.end_ms,
      text: segment.text,
      speaker: segment.speaker ?? null,
    })),
  };
}
