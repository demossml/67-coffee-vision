-- Объектный конвейер: каталог имущества, события объектов, bbox-разметка.
CREATE TABLE IF NOT EXISTS object_catalog (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL DEFAULT 'main',
  name TEXT NOT NULL,
  sku TEXT,
  kind TEXT NOT NULL DEFAULT 'item',
  unit TEXT NOT NULL DEFAULT 'piece',
  critical INTEGER NOT NULL DEFAULT 0,
  metadata_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS object_events (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL DEFAULT 'main',
  camera_id INTEGER NOT NULL,
  zone_id TEXT,
  object_track_id TEXT,
  catalog_id TEXT,
  label TEXT,
  type TEXT NOT NULL,
  ts_ms INTEGER NOT NULL,
  confidence REAL,
  status TEXT NOT NULL DEFAULT 'detected',
  evidence_key TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_object_events_cam_ts ON object_events(camera_id, ts_ms);
CREATE INDEX IF NOT EXISTS idx_object_events_catalog ON object_events(catalog_id, ts_ms);

CREATE TABLE IF NOT EXISTS object_annotations (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  frame_ms INTEGER NOT NULL,
  class_id TEXT NOT NULL,
  bbox_json TEXT NOT NULL,
  track_id TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'confirmed',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_object_annotations_video ON object_annotations(video_id, frame_ms);

ALTER TABLE interaction_events ADD COLUMN zone_id TEXT;
ALTER TABLE interaction_events ADD COLUMN evidence_key TEXT;
