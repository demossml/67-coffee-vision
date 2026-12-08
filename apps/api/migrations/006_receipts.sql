CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE,
  ts_utc TEXT NOT NULL,
  total REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'RUB',
  source TEXT NOT NULL DEFAULT 'manual',
  payload_json TEXT,
  imported_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_receipts_ts ON receipts(ts_utc);
