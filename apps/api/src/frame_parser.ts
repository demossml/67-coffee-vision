/** Потоковый разбор [u32 size][payload] без Buffer.concat на каждый chunk. */
export class FrameParser {
  private chunks: Buffer[] = [];
  private length = 0;

  constructor(private readonly maxFrameBytes = 8 * 1024 * 1024) {}

  get buffered(): number {
    return this.length;
  }

  push(chunk: Buffer): Buffer[] {
    if (chunk.length > 0) {
      this.chunks.push(chunk);
      this.length += chunk.length;
    }
    return this.drain();
  }

  /** Остаток незавершённого кадра (для диагностики/завершения потока). */
  flush(): Buffer {
    const rest = this.consume(this.length);
    return rest;
  }

  private peek(n: number): Buffer | null {
    if (this.length < n) return null;
    const first = this.chunks[0];
    if (first.length >= n) return first.subarray(0, n);
    const parts: Buffer[] = [];
    let need = n;
    for (const chunk of this.chunks) {
      parts.push(chunk);
      need -= chunk.length;
      if (need <= 0) break;
    }
    return Buffer.concat(parts).subarray(0, n);
  }

  private consume(n: number): Buffer {
    const out: Buffer[] = [];
    let left = n;
    while (left > 0 && this.chunks.length > 0) {
      const first = this.chunks[0];
      if (first.length <= left) {
        out.push(first);
        this.chunks.shift();
        this.length -= first.length;
        left -= first.length;
      } else {
        out.push(first.subarray(0, left));
        this.chunks[0] = first.subarray(left);
        this.length -= left;
        left = 0;
      }
    }
    return Buffer.concat(out);
  }

  private skip(n: number): void {
    this.consume(n);
  }

  private drain(): Buffer[] {
    const frames: Buffer[] = [];
    while (this.length >= 4) {
      const header = this.peek(4);
      if (!header) break;
      const size = header.readUInt32BE(0);
      if (size <= 0 || size > this.maxFrameBytes) {
        this.skip(4);
        continue;
      }
      if (this.length < 4 + size) break;
      const frame = this.consume(4 + size);
      frames.push(frame.subarray(4));
    }
    return frames;
  }
}
