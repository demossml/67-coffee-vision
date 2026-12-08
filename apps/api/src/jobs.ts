/** Очередь фоновых заданий (один исполнитель, локально). */
import type { Db, Row } from "./db.js";

export type Progress = (progress: number, message?: string) => void;
export type JobHandler = (payload: Row, progress: Progress) => Promise<Row>;

export class JobRunner {
  private queue: string[] = [];
  private active = false;

  constructor(
    private readonly db: Db,
    private readonly handlers: Record<string, JobHandler>,
  ) {}

  enqueue(kind: string, payload: Row = {}): Row {
    const job = this.db.insertJob(kind, payload);
    this.queue.push(job.id as string);
    void this.loop();
    return job;
  }

  private async loop(): Promise<void> {
    if (this.active) return;
    this.active = true;
    try {
      while (this.queue.length > 0) {
        const id = this.queue.shift()!;
        const job = this.db.getJob(id);
        if (!job) continue;
        const handler = this.handlers[job.kind as string];
        if (!handler) {
          this.db.updateJob(id, { status: "error", message: `Нет обработчика: ${job.kind}` });
          continue;
        }
        this.db.updateJob(id, { status: "running", progress: 0.05, message: "Старт" });
        const progress: Progress = (p, msg) =>
          this.db.updateJob(id, {
            progress: Math.max(0, Math.min(1, p)),
            message: msg ?? null,
          });
        try {
          const payload = JSON.parse((job.payload_json as string) || "{}") as Row;
          const result = await handler(payload, progress);
          this.db.updateJob(id, {
            status: "done",
            progress: 1,
            message: "Готово",
            result_json: JSON.stringify(result),
          });
        } catch (err) {
          this.db.updateJob(id, {
            status: "error",
            message: err instanceof Error ? err.message : String(err),
          });
        }
      }
    } finally {
      this.active = false;
    }
  }
}
