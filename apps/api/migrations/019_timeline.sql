CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL DEFAULT 'main',
  name TEXT NOT NULL,
  settings_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS timeline_tracks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'video',
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  muted INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS timeline_items (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  in_ms INTEGER NOT NULL DEFAULT 0,
  out_ms INTEGER,
  start_ms INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER,
  text TEXT,
  style_json TEXT,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_timeline_items_track ON timeline_items(track_id, sort);

CREATE TABLE IF NOT EXISTS renders (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  path_key TEXT,
  sha256 TEXT,
  duration_ms INTEGER,
  manifest_json TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
);
