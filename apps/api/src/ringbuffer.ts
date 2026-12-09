/** Кольцевой буфер кадров в памяти: время + байты, pin, поиск по fid. */
export interface RingFrame {
  fid: number;
  ts_ms: number;
  wall_ms: number;
  jpeg: Buffer;
  meta?: unknown;
}

export interface RingStats {
  frames: number;
  bytes: number;
  seconds: number;
  oldestMs: number | null;
  newestMs: number | null;
}

export class RingBuffer {
  private frames: RingFrame[] = [];
  private bytes = 0;
  private pinnedFrom: number | null = null;

  constructor(
    private readonly maxMs: number,
    private readonly maxBytes: number,
    private readonly now: () => number = Date.now,
  ) {}

  push(frame: RingFrame): { dropped: number } {
    this.frames.push(frame);
    this.bytes += frame.jpeg.length;
    let dropped = 0;
    const cutoff = frame.wall_ms - this.maxMs;
    while (this.frames.length > 1 && this.frames[0].wall_ms < cutoff) {
      if (this.isPinned(this.frames[0].wall_ms)) break;
      this.dropOldest();
      dropped += 1;
    }
    while (this.bytes > this.maxBytes && this.frames.length > 1) {
      if (this.isPinned(this.frames[0].wall_ms)) break;
      this.dropOldest();
      dropped += 1;
    }
    return { dropped };
  }

  private dropOldest(): void {
    const old = this.frames.shift();
    if (old) this.bytes -= old.jpeg.length;
  }

  private isPinned(wallMs: number): boolean {
    return this.pinnedFrom !== null && wallMs >= this.pinnedFrom;
  }

  /** Запретить вытеснение кадров от wallMs до истечения TTL. */
  pin(fromMs: number, ttlMs: number): void {
    this.pinnedFrom = fromMs;
    const expire = this.now() + ttlMs;
    setTimeout(() => {
      if (this.pinnedFrom === fromMs) this.pinnedFrom = null;
    }, ttlMs).unref?.();
    void expire;
  }

  get(fid: number): RingFrame | undefined {
    return this.frames.find((frame) => frame.fid === fid);
  }

  range(fromMs: number, toMs: number): RingFrame[] {
    return this.frames.filter((frame) => frame.wall_ms >= fromMs && frame.wall_ms <= toMs);
  }

  latest(): RingFrame | undefined {
    return this.frames[this.frames.length - 1];
  }

  stats(): RingStats {
    const first = this.frames[0];
    const last = this.frames[this.frames.length - 1];
    return {
      frames: this.frames.length,
      bytes: this.bytes,
      seconds: first && last ? (last.wall_ms - first.wall_ms) / 1000 : 0,
      oldestMs: first?.wall_ms ?? null,
      newestMs: last?.wall_ms ?? null,
    };
  }
}


/** Делит общий бюджет RAM между камерами, не опускаясь ниже 32 МБ. */
export function allocateRingMb(totalMb: number, cameras: number): number {
  const safeCameras = Math.max(1, Math.floor(cameras));
  const safeTotal = Math.max(32, Math.floor(totalMb));
  return Math.max(32, Math.floor(safeTotal / safeCameras));
}
