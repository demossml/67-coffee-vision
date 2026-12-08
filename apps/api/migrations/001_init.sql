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
