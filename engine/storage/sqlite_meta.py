"""Локальный MetaStore на SQLite (WAL). Без облака."""
from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Optional

SCHEMA = """
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  source_id INTEGER,
  camera_id INTEGER,
  filename TEXT NOT NULL,
  path_key TEXT NOT NULL,
  sha256 TEXT,
  duration_ms INTEGER,
  width INTEGER,
  height INTEGER,
  fps REAL,
  size_bytes INTEGER,
  recorded_at TEXT,
  imported_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'imported',
  error TEXT
);

CREATE TABLE IF NOT EXISTS annotations (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  track_id TEXT,
  camera_id INTEGER,
  class_id TEXT NOT NULL,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  confidence REAL,
  annotator TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed',
  version INTEGER NOT NULL DEFAULT 1,
  supersedes_id TEXT,
  created_at TEXT NOT NULL,
  CHECK (end_ms > start_ms),
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS annotation_history (
  id TEXT PRIMARY KEY,
  annotation_id TEXT NOT NULL,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  by_whom TEXT,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS action_classes (
  id TEXT PRIMARY KEY,
  parent_id TEXT,
  name_ru TEXT NOT NULL,
  key TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS models (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  vendor TEXT,
  source_url TEXT,
  task TEXT NOT NULL,
  format TEXT NOT NULL,
  architecture TEXT,
  license TEXT,
  sha256 TEXT,
  input_spec_json TEXT,
  output_spec_json TEXT,
  resources_json TEXT,
  installed_at TEXT,
  status TEXT NOT NULL DEFAULT 'available',
  metrics_json TEXT,
  manifest_json TEXT,
  path_key TEXT
);

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  task TEXT NOT NULL DEFAULT 'action_recognition',
  created_at TEXT NOT NULL,
  split_policy_json TEXT,
  stats_json TEXT,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS dataset_items (
  dataset_id TEXT NOT NULL,
  annotation_id TEXT NOT NULL,
  split TEXT NOT NULL,
  PRIMARY KEY (dataset_id, annotation_id),
  FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE,
  FOREIGN KEY (annotation_id) REFERENCES annotations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY,
  dataset_id TEXT,
  base_model_id TEXT,
  algorithm TEXT,
  params_json TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  started_at TEXT,
  finished_at TEXT,
  log_key TEXT,
  metrics_json TEXT,
  result_model_id TEXT
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  video_id TEXT,
  camera_id INTEGER,
  track_id TEXT,
  type TEXT NOT NULL,
  start_ms INTEGER,
  ts_utc TEXT,
  duration_ms INTEGER,
  confidence REAL,
  status TEXT NOT NULL DEFAULT 'detected',
  model_id TEXT,
  model_version TEXT,
  payload_json TEXT
);

CREATE TABLE IF NOT EXISTS zones (
  id TEXT PRIMARY KEY,
  camera_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  purpose TEXT,
  polygon_json TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  progress REAL NOT NULL DEFAULT 0,
  message TEXT,
  payload_json TEXT,
  result_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
"""

DEFAULT_CLASSES = [
    ("cls_grinder", None, "Работа с кофемолкой", "grinder", "#002FA7", 10),
    ("cls_espresso", None, "Работа с кофемашиной", "espresso_machine", "#001F6B", 20),
    ("cls_dosing", None, "Дозирование кофе", "dosing", "#3D5AFE", 30),
    ("cls_tamping", None, "Темперовка", "tamping", "#536DFE", 40),
    ("cls_milk", None, "Работа с молоком", "milk_steaming", "#7C9CFF", 50),
    ("cls_cup", None, "Работа с чашкой", "cup_handling", "#90A4AE", 60),
    ("cls_prep", None, "Приготовление напитка", "drink_preparation", "#00897B", 70),
    ("cls_handover", None, "Выдача заказа", "drink_handover", "#43A047", 80),
    ("cls_clean", None, "Уборка", "cleaning", "#FB8C00", 90),
    ("cls_move", None, "Перемещение", "movement", "#8D6E63", 100),
    ("cls_idle", None, "Простой", "idle", "#BDBDBD", 110),
    ("cls_other", None, "Другое", "other", "#78909C", 120),
]


def new_id(prefix: str = "") -> str:
    u = uuid.uuid4().hex[:16]
    return f"{prefix}{u}" if prefix else u


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


class MetaStore:
    def __init__(self, db_path: str | Path) -> None:
        self.path = Path(db_path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(str(self.path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.executescript(SCHEMA)
            self._seed_classes()
            self._seed_pose_model()
            self._conn.commit()

    def _seed_classes(self) -> None:
        cur = self._conn.execute("SELECT COUNT(*) AS c FROM action_classes")
        if cur.fetchone()["c"] == 0:
            self._conn.executemany(
                "INSERT INTO action_classes (id, parent_id, name_ru, key, color, sort) VALUES (?,?,?,?,?,?)",
                DEFAULT_CLASSES,
            )

    def _seed_pose_model(self) -> None:
        cur = self._conn.execute("SELECT COUNT(*) AS c FROM models WHERE id=?", ("mediapipe-pose-lite",))
        if cur.fetchone()["c"] == 0:
            self._conn.execute(
                """INSERT INTO models (id, name, version, vendor, task, format, architecture, license, status, path_key, installed_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    "mediapipe-pose-lite",
                    "MediaPipe Pose Landmarker Lite",
                    "1.0.0",
                    "Google",
                    "pose_estimation",
                    "mediapipe_task",
                    "BlazePose",
                    "Apache-2.0",
                    "active",
                    "models/pose_landmarker_lite.task",
                    now_iso(),
                ),
            )

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    # ---- generic helpers ----
    def _rows(self, sql: str, args: tuple = ()) -> list[dict[str, Any]]:
        with self._lock:
            cur = self._conn.execute(sql, args)
            return [dict(r) for r in cur.fetchall()]

    def _one(self, sql: str, args: tuple = ()) -> Optional[dict[str, Any]]:
        with self._lock:
            cur = self._conn.execute(sql, args)
            row = cur.fetchone()
            return dict(row) if row else None

    def _exec(self, sql: str, args: tuple = ()) -> None:
        with self._lock:
            self._conn.execute(sql, args)
            self._conn.commit()

    # ---- videos ----
    def insert_video(self, row: dict[str, Any]) -> dict[str, Any]:
        vid = row.get("id") or new_id("vid_")
        self._exec(
            """INSERT INTO videos (id, source_id, camera_id, filename, path_key, sha256, duration_ms,
               width, height, fps, size_bytes, recorded_at, imported_at, status, error)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                vid,
                row.get("source_id"),
                row.get("camera_id"),
                row["filename"],
                row["path_key"],
                row.get("sha256"),
                row.get("duration_ms"),
                row.get("width"),
                row.get("height"),
                row.get("fps"),
                row.get("size_bytes"),
                row.get("recorded_at"),
                row.get("imported_at") or now_iso(),
                row.get("status") or "imported",
                row.get("error"),
            ),
        )
        return self.get_video(vid)  # type: ignore

    def list_videos(self) -> list[dict[str, Any]]:
        return self._rows("SELECT * FROM videos ORDER BY imported_at DESC")

    def get_video(self, video_id: str) -> Optional[dict[str, Any]]:
        return self._one("SELECT * FROM videos WHERE id=?", (video_id,))

    def update_video(self, video_id: str, **fields: Any) -> Optional[dict[str, Any]]:
        if not fields:
            return self.get_video(video_id)
        cols = ", ".join(f"{k}=?" for k in fields)
        self._exec(f"UPDATE videos SET {cols} WHERE id=?", (*fields.values(), video_id))
        return self.get_video(video_id)

    def delete_video(self, video_id: str) -> bool:
        # RESTRICT if annotations exist
        anns = self._one("SELECT COUNT(*) AS c FROM annotations WHERE video_id=?", (video_id,))
        if anns and anns["c"] > 0:
            raise ValueError("У видео есть разметка — сначала удалите аннотации")
        self._exec("DELETE FROM videos WHERE id=?", (video_id,))
        return True

    # ---- annotations ----
    def insert_annotation(self, row: dict[str, Any]) -> dict[str, Any]:
        aid = row.get("id") or new_id("ann_")
        created = row.get("created_at") or now_iso()
        self._exec(
            """INSERT INTO annotations (id, video_id, track_id, camera_id, class_id, start_ms, end_ms,
               source, confidence, annotator, status, version, supersedes_id, created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                aid,
                row["video_id"],
                row.get("track_id"),
                row.get("camera_id"),
                row["class_id"],
                row["start_ms"],
                row["end_ms"],
                row.get("source") or "manual",
                row.get("confidence"),
                row.get("annotator"),
                row.get("status") or "confirmed",
                row.get("version") or 1,
                row.get("supersedes_id"),
                created,
            ),
        )
        self._exec(
            """INSERT INTO annotation_history (id, annotation_id, action, before_json, after_json, by_whom, at)
               VALUES (?,?,?,?,?,?,?)""",
            (new_id("hist_"), aid, "create", None, json.dumps(row, ensure_ascii=False), row.get("annotator"), created),
        )
        return self.get_annotation(aid)  # type: ignore

    def list_annotations(self, video_id: Optional[str] = None) -> list[dict[str, Any]]:
        if video_id:
            return self._rows("SELECT * FROM annotations WHERE video_id=? ORDER BY start_ms", (video_id,))
        return self._rows("SELECT * FROM annotations ORDER BY created_at DESC")

    def get_annotation(self, ann_id: str) -> Optional[dict[str, Any]]:
        return self._one("SELECT * FROM annotations WHERE id=?", (ann_id,))

    def update_annotation(self, ann_id: str, **fields: Any) -> Optional[dict[str, Any]]:
        before = self.get_annotation(ann_id)
        if not before:
            return None
        if not fields:
            return before
        cols = ", ".join(f"{k}=?" for k in fields)
        self._exec(f"UPDATE annotations SET {cols} WHERE id=?", (*fields.values(), ann_id))
        after = self.get_annotation(ann_id)
        self._exec(
            """INSERT INTO annotation_history (id, annotation_id, action, before_json, after_json, by_whom, at)
               VALUES (?,?,?,?,?,?,?)""",
            (
                new_id("hist_"),
                ann_id,
                "update",
                json.dumps(before, ensure_ascii=False),
                json.dumps(after, ensure_ascii=False),
                fields.get("annotator"),
                now_iso(),
            ),
        )
        return after

    def delete_annotation(self, ann_id: str) -> bool:
        before = self.get_annotation(ann_id)
        if not before:
            return False
        self._exec("DELETE FROM dataset_items WHERE annotation_id=?", (ann_id,))
        self._exec("DELETE FROM annotations WHERE id=?", (ann_id,))
        self._exec(
            """INSERT INTO annotation_history (id, annotation_id, action, before_json, after_json, by_whom, at)
               VALUES (?,?,?,?,?,?,?)""",
            (new_id("hist_"), ann_id, "delete", json.dumps(before, ensure_ascii=False), None, None, now_iso()),
        )
        return True

    # ---- classes ----
    def list_classes(self, include_archived: bool = False) -> list[dict[str, Any]]:
        if include_archived:
            return self._rows("SELECT * FROM action_classes ORDER BY sort")
        return self._rows("SELECT * FROM action_classes WHERE archived=0 ORDER BY sort")

    # ---- models ----
    def list_models(self) -> list[dict[str, Any]]:
        return self._rows("SELECT * FROM models ORDER BY installed_at DESC")

    def get_model(self, model_id: str) -> Optional[dict[str, Any]]:
        return self._one("SELECT * FROM models WHERE id=?", (model_id,))

    def upsert_model(self, row: dict[str, Any]) -> dict[str, Any]:
        existing = self.get_model(row["id"])
        if existing:
            fields = {k: v for k, v in row.items() if k != "id"}
            cols = ", ".join(f"{k}=?" for k in fields)
            self._exec(f"UPDATE models SET {cols} WHERE id=?", (*fields.values(), row["id"]))
        else:
            self._exec(
                """INSERT INTO models (id, name, version, vendor, source_url, task, format, architecture,
                   license, sha256, status, path_key, installed_at, metrics_json, manifest_json)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    row["id"],
                    row["name"],
                    row.get("version") or "0.0.1",
                    row.get("vendor"),
                    row.get("source_url"),
                    row["task"],
                    row.get("format") or "unknown",
                    row.get("architecture"),
                    row.get("license"),
                    row.get("sha256"),
                    row.get("status") or "available",
                    row.get("path_key"),
                    row.get("installed_at") or now_iso(),
                    row.get("metrics_json"),
                    row.get("manifest_json"),
                ),
            )
        return self.get_model(row["id"])  # type: ignore

    # ---- datasets ----
    def insert_dataset(self, row: dict[str, Any]) -> dict[str, Any]:
        did = row.get("id") or new_id("ds_")
        self._exec(
            """INSERT INTO datasets (id, name, task, created_at, split_policy_json, stats_json, version)
               VALUES (?,?,?,?,?,?,?)""",
            (
                did,
                row["name"],
                row.get("task") or "action_recognition",
                row.get("created_at") or now_iso(),
                row.get("split_policy_json"),
                row.get("stats_json"),
                row.get("version") or 1,
            ),
        )
        return self.get_dataset(did)  # type: ignore

    def list_datasets(self) -> list[dict[str, Any]]:
        return self._rows("SELECT * FROM datasets ORDER BY created_at DESC")

    def get_dataset(self, dataset_id: str) -> Optional[dict[str, Any]]:
        return self._one("SELECT * FROM datasets WHERE id=?", (dataset_id,))

    def add_dataset_item(self, dataset_id: str, annotation_id: str, split: str) -> None:
        self._exec(
            "INSERT OR REPLACE INTO dataset_items (dataset_id, annotation_id, split) VALUES (?,?,?)",
            (dataset_id, annotation_id, split),
        )

    def list_dataset_items(self, dataset_id: str) -> list[dict[str, Any]]:
        return self._rows(
            """SELECT di.*, a.class_id, a.start_ms, a.end_ms, a.video_id
               FROM dataset_items di JOIN annotations a ON a.id=di.annotation_id
               WHERE di.dataset_id=?""",
            (dataset_id,),
        )

    # ---- experiments ----
    def insert_experiment(self, row: dict[str, Any]) -> dict[str, Any]:
        eid = row.get("id") or new_id("exp_")
        self._exec(
            """INSERT INTO experiments (id, dataset_id, base_model_id, algorithm, params_json, status,
               started_at, finished_at, log_key, metrics_json, result_model_id)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
            (
                eid,
                row.get("dataset_id"),
                row.get("base_model_id"),
                row.get("algorithm"),
                row.get("params_json"),
                row.get("status") or "pending",
                row.get("started_at"),
                row.get("finished_at"),
                row.get("log_key"),
                row.get("metrics_json"),
                row.get("result_model_id"),
            ),
        )
        return self.get_experiment(eid)  # type: ignore

    def list_experiments(self) -> list[dict[str, Any]]:
        return self._rows("SELECT * FROM experiments ORDER BY started_at DESC NULLS LAST, id DESC")

    def get_experiment(self, exp_id: str) -> Optional[dict[str, Any]]:
        return self._one("SELECT * FROM experiments WHERE id=?", (exp_id,))

    def update_experiment(self, exp_id: str, **fields: Any) -> Optional[dict[str, Any]]:
        if not fields:
            return self.get_experiment(exp_id)
        cols = ", ".join(f"{k}=?" for k in fields)
        self._exec(f"UPDATE experiments SET {cols} WHERE id=?", (*fields.values(), exp_id))
        return self.get_experiment(exp_id)

    # ---- events / zones ----
    def list_events(self, video_id: Optional[str] = None) -> list[dict[str, Any]]:
        if video_id:
            return self._rows("SELECT * FROM events WHERE video_id=? ORDER BY start_ms", (video_id,))
        return self._rows("SELECT * FROM events ORDER BY ts_utc DESC LIMIT 200")

    def insert_event(self, row: dict[str, Any]) -> dict[str, Any]:
        eid = row.get("id") or new_id("evt_")
        self._exec(
            """INSERT INTO events (id, video_id, camera_id, track_id, type, start_ms, ts_utc, duration_ms,
               confidence, status, model_id, model_version, payload_json)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                eid,
                row.get("video_id"),
                row.get("camera_id"),
                row.get("track_id"),
                row["type"],
                row.get("start_ms"),
                row.get("ts_utc") or now_iso(),
                row.get("duration_ms"),
                row.get("confidence"),
                row.get("status") or "detected",
                row.get("model_id"),
                row.get("model_version"),
                row.get("payload_json"),
            ),
        )
        return self._one("SELECT * FROM events WHERE id=?", (eid))  # type: ignore

    def list_zones(self, camera_id: Optional[int] = None) -> list[dict[str, Any]]:
        if camera_id is not None:
            return self._rows("SELECT * FROM zones WHERE camera_id=?", (camera_id,))
        return self._rows("SELECT * FROM zones")

    def upsert_zone(self, row: dict[str, Any]) -> dict[str, Any]:
        zid = row.get("id") or new_id("zone_")
        existing = self._one("SELECT id FROM zones WHERE id=?", (zid,))
        if existing:
            self._exec(
                "UPDATE zones SET name=?, purpose=?, polygon_json=?, version=version+1 WHERE id=?",
                (row["name"], row.get("purpose"), row["polygon_json"], zid),
            )
        else:
            self._exec(
                "INSERT INTO zones (id, camera_id, name, purpose, polygon_json) VALUES (?,?,?,?,?)",
                (zid, row["camera_id"], row["name"], row.get("purpose"), row["polygon_json"]),
            )
        return self._one("SELECT * FROM zones WHERE id=?", (zid,))  # type: ignore

    # ---- jobs ----
    def insert_job(self, kind: str, payload: Optional[dict] = None) -> dict[str, Any]:
        jid = new_id("job_")
        ts = now_iso()
        self._exec(
            """INSERT INTO jobs (id, kind, status, progress, message, payload_json, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?)""",
            (jid, kind, "queued", 0.0, None, json.dumps(payload or {}), ts, ts),
        )
        return self.get_job(jid)  # type: ignore

    def get_job(self, job_id: str) -> Optional[dict[str, Any]]:
        return self._one("SELECT * FROM jobs WHERE id=?", (job_id,))

    def list_jobs(self) -> list[dict[str, Any]]:
        return self._rows("SELECT * FROM jobs ORDER BY created_at DESC LIMIT 100")

    def update_job(self, job_id: str, **fields: Any) -> Optional[dict[str, Any]]:
        fields["updated_at"] = now_iso()
        cols = ", ".join(f"{k}=?" for k in fields)
        self._exec(f"UPDATE jobs SET {cols} WHERE id=?", (*fields.values(), job_id))
        return self.get_job(job_id)

    # ---- app settings (runtime, Studio → Настройки) ----
    def get_settings(self) -> dict[str, str]:
        rows = self._rows("SELECT key, value FROM app_settings")
        return {r["key"]: r["value"] for r in rows}

    def set_settings(self, values: dict[str, str]) -> None:
        ts = now_iso()
        with self._lock:
            for key, value in values.items():
                self._conn.execute(
                    """INSERT INTO app_settings (key, value, updated_at) VALUES (?,?,?)
                       ON CONFLICT(key) DO UPDATE SET value=excluded.value,
                       updated_at=excluded.updated_at""",
                    (key, str(value), ts),
                )
            self._conn.commit()
