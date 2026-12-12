CREATE TABLE IF NOT EXISTS activity_windows (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL DEFAULT 'main',
  camera_id INTEGER NOT NULL,
  track_id TEXT,
  type TEXT NOT NULL,
  zone_id TEXT,
  started_ms INTEGER NOT NULL,
  ended_ms INTEGER,
  duration_ms INTEGER,
  confidence REAL,
  status TEXT NOT NULL DEFAULT 'detected',
  evidence_key TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_cam_start ON activity_windows(camera_id, started_ms);
CREATE INDEX IF NOT EXISTS idx_activity_type ON activity_windows(type, started_ms);
