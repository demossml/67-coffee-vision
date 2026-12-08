/** Локальный BlobStore: видео, позы, модели, миниатюры. Только диск. */
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve, dirname, sep } from "node:path";

export class BlobStore {
  readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
    for (const sub of ["videos", "poses", "thumbnails", "models", "exports", "logs"]) {
      mkdirSync(resolve(this.root, sub), { recursive: true });
    }
  }

  path(key: string): string {
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep) && p !== this.root) {
      throw new Error("Недопустимый путь");
    }
    return p;
  }

  putBytes(key: string, data: Buffer): string {
    const dest = this.path(key);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, data);
    return dest;
  }

  readBytes(key: string): Buffer {
    return readFileSync(this.path(key));
  }

  delete(key: string): void {
    try {
      unlinkSync(this.path(key));
    } catch {
      /* файла нет — ок */
    }
  }
}
