CREATE TABLE IF NOT EXISTS camera_logs (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  source_id INTEGER,
  level TEXT NOT NULL,
  event TEXT NOT NULL,
  message TEXT NOT NULL,
  meta_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_camera_logs_time ON camera_logs(at DESC);
CREATE INDEX IF NOT EXISTS idx_camera_logs_source_time ON camera_logs(source_id, at DESC);
