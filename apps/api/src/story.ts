/** Черновое понимание live: наблюдения и события → связное описание. */
export interface StoryEvent {
  id: string;
  type: string;
  ts_utc?: string | null;
  duration_ms?: number | null;
  payload_json?: string | null;
}

export interface StoryItem {
  ts: string;
  kind: "observation" | "event";
  text: string;
  confidence: "high" | "medium" | "low";
  event_id?: string;
}

function zoneName(event: StoryEvent): string {
  try {
    const payload = JSON.parse(String(event.payload_json ?? "{}")) as { zone_name?: string };
    return payload.zone_name ?? "зона";
  } catch {
    return "зона";
  }
}

function seconds(ms: number | null | undefined): string {
  const value = Math.max(0, Math.round(Number(ms ?? 0) / 1000));
  return `${value} с`;
}

export function buildStory(
  events: StoryEvent[],
  options: { people?: number; hands?: number; tracks?: number; objects?: string[]; interactions?: string[]; interactionEvents?: Array<{ type: string; label: string; status: string; confidence?: number | null; ts_ms: number }>; now?: Date } = {},
): { items: StoryItem[]; text: string } {
  const items: StoryItem[] = [];
  const sorted = [...events].sort((a, b) => Date.parse(a.ts_utc ?? "") - Date.parse(b.ts_utc ?? ""));
  const cleaned: StoryEvent[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const current = sorted[i];
    const next = sorted[i + 1];
    const shortPair =
      current.type === "zone_enter" &&
      next?.type === "zone_exit" &&
      zoneName(current) === zoneName(next) &&
      Math.abs(Date.parse(next.ts_utc ?? "") - Date.parse(current.ts_utc ?? "")) < 5000 &&
      Number(next.duration_ms ?? 0) < 1000;
    if (shortPair) {
      i += 1;
      continue;
    }
    cleaned.push(current);
  }

  let lastText = "";
  let lastTs = 0;
  for (const event of cleaned) {
    const ts = event.ts_utc ?? new Date().toISOString();
    const eventTs = Date.parse(ts);
    const push = (text: string, confidence: "high" | "medium" | "low") => {
      if (text === lastText && Math.abs(eventTs - lastTs) < 10_000) return;
      items.push({ ts, kind: "event", text, confidence, event_id: event.id });
      lastText = text;
      lastTs = eventTs;
    };
    if (event.type === "zone_enter") {
      push(`Человек вошёл в зону «${zoneName(event)}».`, "medium");
    } else if (event.type === "zone_exit") {
      push(`Человек вышел из зоны «${zoneName(event)}» (${seconds(event.duration_ms)}).`, "medium");
    } else if (event.type === "zone_dwell") {
      push(`Человек оставался в зоне «${zoneName(event)}» ${seconds(event.duration_ms)}.`, "medium");
    } else {
      push(`Событие: ${event.type}.`, "low");
    }
  }

  const now = options.now ?? new Date();
  const confirmed = (options.interactionEvents ?? []).filter((event) => event.status === "confirmed");
  if (confirmed.length > 0) {
    const phrases: Record<string, string> = {
      object_pickup: "взял предмет",
      object_moved: "переместил предмет",
      object_placed: "поставил предмет",
      object_released: "отпустил предмет",
      interaction_completed: "завершил взаимодействие",
    };
    for (const event of confirmed) {
      items.push({
        ts: new Date(event.ts_ms).toISOString(),
        kind: "event",
        text: `Человек ${phrases[event.type] ?? event.type} «${event.label}».`,
        confidence: (event.confidence ?? 0) >= 0.7 ? "medium" : "low",
      });
    }
  }
  if (options.hands !== undefined) {
    items.push({
      ts: now.toISOString(),
      kind: "observation",
      text: options.hands > 0 ? `Видно кистей: ${options.hands}.` : "Кисти рук не обнаружены.",
      confidence: "medium",
    });
  }
  if (options.interactions !== undefined && options.interactions.length > 0) {
    const labels = [...new Set(options.interactions)].slice(0, 5);
    items.push({
      ts: now.toISOString(),
      kind: "observation",
      text: `Рука рядом с объектом: ${labels.join(", ")}.`,
      confidence: "low",
    });
  }
  if (options.objects !== undefined) {
    const labels = [...new Set(options.objects)].slice(0, 6);
    items.push({
      ts: now.toISOString(),
      kind: "observation",
      text: labels.length > 0 ? `Обнаружены объекты: ${labels.join(", ")}.` : "Объекты не обнаружены.",
      confidence: "medium",
    });
  }
  if (options.tracks !== undefined && options.tracks > 0) {
    items.push({
      ts: now.toISOString(),
      kind: "observation",
      text: `Отслеживается треков: ${options.tracks}.`,
      confidence: "medium",
    });
  }
  if (options.people !== undefined) {
    items.push({
      ts: now.toISOString(),
      kind: "observation",
      text: options.people > 0 ? `Сейчас в кадре человек: ${options.people}.` : "Сейчас в кадре людей нет.",
      confidence: "high",
    });
  }

  const text = items.map((item) => item.text).join(" ");
  return { items: items.slice(-100), text };
}
