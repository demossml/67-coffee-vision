-- Интерактивный Live: bbox-объекты, действия и live-items датасета.
CREATE TABLE IF NOT EXISTS live_object_annotations (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL DEFAULT 'main',
  camera_id INTEGER NOT NULL,
  fid INTEGER NOT NULL,
  wall_ms INTEGER NOT NULL,
  ts_ms INTEGER,
  bbox_json TEXT NOT NULL,
  class_id TEXT NOT NULL,
  catalog_id TEXT,
  track_id TEXT,
  note TEXT,
  source TEXT NOT NULL DEFAULT 'human',
  status TEXT NOT NULL DEFAULT 'confirmed',
  version INTEGER NOT NULL DEFAULT 1,
  supersedes_id TEXT,
  frame_key TEXT,
  capture_id TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_objects_cam_wall ON live_object_annotations(camera_id, wall_ms DESC);
CREATE INDEX IF NOT EXISTS idx_live_objects_cam_fid ON live_object_annotations(camera_id, fid);

CREATE TABLE IF NOT EXISTS live_action_annotations (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL DEFAULT 'main',
  camera_id INTEGER NOT NULL,
  start_wall_ms INTEGER NOT NULL,
  end_wall_ms INTEGER NOT NULL,
  start_fid INTEGER,
  end_fid INTEGER,
  action_class_id TEXT NOT NULL,
  track_id TEXT,
  object_annotation_id TEXT,
  note TEXT,
  source TEXT NOT NULL DEFAULT 'human',
  status TEXT NOT NULL DEFAULT 'confirmed',
  version INTEGER NOT NULL DEFAULT 1,
  supersedes_id TEXT,
  capture_id TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  CHECK (end_wall_ms >= start_wall_ms)
);
CREATE INDEX IF NOT EXISTS idx_live_actions_cam_wall ON live_action_annotations(camera_id, start_wall_ms DESC);

CREATE TABLE IF NOT EXISTS dataset_live_items (
  dataset_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  annotation_id TEXT NOT NULL,
  split TEXT NOT NULL DEFAULT 'train',
  frame_key TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (dataset_id, kind, annotation_id),
  FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_dataset_live_kind ON dataset_live_items(dataset_id, kind);
