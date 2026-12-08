CREATE TABLE IF NOT EXISTS clips (
  id TEXT PRIMARY KEY,
  event_id TEXT,
  video_id TEXT NOT NULL,
  path_key TEXT NOT NULL,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clips_event ON clips(event_id);
