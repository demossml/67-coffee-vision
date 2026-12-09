/** Единая политика событий: пороги, cooldown, merge, гистерезис. */
export interface EventPolicy {
  dwellMs: number;
  debounceMs: number;
  hysteresisIn: number;
  hysteresisOut: number;
  cooldownMs: number;
  mergeGapMs: number;
  minConfidence: number;
  confidentThreshold: number;
}

export const DEFAULT_EVENT_POLICY: EventPolicy = {
  dwellMs: 60_000,
  debounceMs: 5_000,
  hysteresisIn: 2,
  hysteresisOut: 4,
  cooldownMs: 0,
  mergeGapMs: 0,
  minConfidence: 0.55,
  confidentThreshold: 0.8,
};

export class EventGate {
  private lastAt = new Map<string, number>();

  constructor(private policy: EventPolicy = DEFAULT_EVENT_POLICY) {}

  update(policy: Partial<EventPolicy>): void {
    this.policy = { ...this.policy, ...policy };
  }

  shouldEnter(streak: number): boolean {
    return streak >= this.policy.hysteresisIn;
  }

  shouldExit(streak: number): boolean {
    return streak >= this.policy.hysteresisOut;
  }

  /** Cooldown и merge по ключу (камера+класс+трек). */
  accept(key: string, ts: number): boolean {
    const last = this.lastAt.get(key);
    if (last !== undefined) {
      const gap = ts - last;
      if (gap < this.policy.cooldownMs) return false;
      if (gap < this.policy.mergeGapMs) return false;
    }
    this.lastAt.set(key, ts);
    return true;
  }

  reset(): void {
    this.lastAt.clear();
  }
}
