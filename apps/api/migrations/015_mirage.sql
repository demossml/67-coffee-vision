-- Локальный VLM Cactus Mirage: результаты описания кадров (сцена/объекты/OCR).
CREATE TABLE IF NOT EXISTS mirage_observations (
  id TEXT PRIMARY KEY,
  camera_id INTEGER NOT NULL,
  fid INTEGER,
  ts_ms INTEGER NOT NULL,
  inference_ms INTEGER,
  init_ms INTEGER,
  sections TEXT,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mirage_camera_ts ON mirage_observations(camera_id, ts_ms DESC);
