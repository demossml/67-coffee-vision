CREATE TABLE IF NOT EXISTS interaction_events (
  id TEXT PRIMARY KEY,
  camera_id INTEGER NOT NULL,
  object_id TEXT NOT NULL,
  label TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  confidence REAL,
  ts_ms INTEGER NOT NULL,
  from_json TEXT,
  to_json TEXT,
  states_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_interactions_cam_ts ON interaction_events(camera_id, ts_ms);
