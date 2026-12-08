"""Очередь фоновых заданий (один worker-поток). Локально."""
from __future__ import annotations

import json
import threading
import traceback
from typing import Any, Callable, Optional

from engine.storage.sqlite_meta import MetaStore, now_iso


class JobRunner:
    def __init__(self, meta: MetaStore) -> None:
        self.meta = meta
        self._handlers: dict[str, Callable[[dict, Any], dict]] = {}
        self._thread: Optional[threading.Thread] = None
        self._stop = threading.Event()
        self._cv = threading.Condition()
        self._queue: list[str] = []
        self._ctx: dict[str, Any] = {}

    def set_context(self, **kwargs: Any) -> None:
        self._ctx.update(kwargs)

    def register(self, kind: str, handler: Callable[[dict, Any], dict]) -> None:
        self._handlers[kind] = handler

    def enqueue(self, kind: str, payload: Optional[dict] = None) -> dict:
        job = self.meta.insert_job(kind, payload)
        with self._cv:
            self._queue.append(job["id"])
            self._cv.notify()
        self._ensure_worker()
        return job

    def _ensure_worker(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._loop, daemon=True, name="job-runner")
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        with self._cv:
            self._cv.notify_all()

    def _loop(self) -> None:
        while not self._stop.is_set():
            with self._cv:
                while not self._queue and not self._stop.is_set():
                    self._cv.wait(timeout=1.0)
                if self._stop.is_set():
                    break
                job_id = self._queue.pop(0) if self._queue else None
            if not job_id:
                continue
            job = self.meta.get_job(job_id)
            if not job:
                continue
            handler = self._handlers.get(job["kind"])
            if not handler:
                self.meta.update_job(job_id, status="error", message=f"Нет обработчика: {job['kind']}")
                continue
            self.meta.update_job(job_id, status="running", progress=0.05, message="Старт")
            try:
                payload = json.loads(job.get("payload_json") or "{}")

                def progress(p: float, msg: str = "") -> None:
                    self.meta.update_job(job_id, progress=max(0.0, min(1.0, p)), message=msg or None)

                result = handler(payload, {"progress": progress, **self._ctx})
                self.meta.update_job(
                    job_id,
                    status="done",
                    progress=1.0,
                    message="Готово",
                    result_json=json.dumps(result, ensure_ascii=False),
                )
            except Exception as exc:  # noqa: BLE001
                self.meta.update_job(
                    job_id,
                    status="error",
                    message=str(exc),
                    result_json=json.dumps({"traceback": traceback.format_exc()}),
                )
