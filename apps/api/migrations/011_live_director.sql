CREATE TABLE IF NOT EXISTS captures (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL DEFAULT 'main',
  camera_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  t0_ms INTEGER NOT NULL,
  t1_ms INTEGER,
  fps REAL,
  width INTEGER,
  height INTEGER,
  frame_count INTEGER,
  mp4_key TEXT,
  meta_key TEXT,
  bytes INTEGER,
  status TEXT NOT NULL DEFAULT 'recording',
  pinned INTEGER NOT NULL DEFAULT 0,
  redacted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_captures_cam_t ON captures(camera_id, t0_ms);

CREATE TABLE IF NOT EXISTS markers (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL DEFAULT 'main',
  camera_id INTEGER NOT NULL,
  ts_ms INTEGER NOT NULL,
  end_ts_ms INTEGER,
  fid INTEGER,
  kind TEXT NOT NULL,
  class_id TEXT,
  track_id TEXT,
  note TEXT,
  source TEXT NOT NULL DEFAULT 'human',
  event_id TEXT,
  episode_id TEXT,
  capture_id TEXT,
  shift_id TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS overlays (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  geometry_json TEXT NOT NULL,
  style_json TEXT,
  ts_ms INTEGER NOT NULL,
  from_ms INTEGER,
  to_ms INTEGER,
  track_id TEXT,
  purpose TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS event_policies (
  id TEXT PRIMARY KEY,
  camera_id INTEGER,
  class_key TEXT,
  params_json TEXT NOT NULL,
  muted_until TEXT,
  updated_at TEXT NOT NULL
);

ALTER TABLE events ADD COLUMN capture_id TEXT;
ALTER TABLE events ADD COLUMN episode_id TEXT;
ALTER TABLE events ADD COLUMN origin TEXT NOT NULL DEFAULT 'rule';
ALTER TABLE events ADD COLUMN class_key TEXT;
ALTER TABLE events ADD COLUMN t0_ms INTEGER;
ALTER TABLE events ADD COLUMN t1_ms INTEGER;
