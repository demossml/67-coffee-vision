/** Пути проекта и запуск Python-инструментов (MediaPipe/sklearn). */
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/** Корень репозитория: apps/api/src или apps/api/dist → ../../.. */
export const REPO_ROOT = resolve(here, "../../..");
export const TOOLS_DIR = join(REPO_ROOT, "tools", "python");

export function pythonBin(): string {
  if (process.env.PYTHON_BIN) return process.env.PYTHON_BIN;
  const venv = join(REPO_ROOT, ".venv", "bin", "python");
  return existsSync(venv) ? venv : "python3";
}

export function toolPath(name: string): string {
  return join(TOOLS_DIR, name);
}
