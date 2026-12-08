CREATE TABLE IF NOT EXISTS tracks (
  id TEXT PRIMARY KEY,
  camera_id INTEGER NOT NULL,
  track_key TEXT NOT NULL,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  bbox_json TEXT,
  state TEXT NOT NULL DEFAULT 'active'
);

CREATE INDEX IF NOT EXISTS idx_tracks_camera ON tracks(camera_id, last_seen);
