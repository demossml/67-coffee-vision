CREATE TABLE IF NOT EXISTS reconciliations (
  id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL UNIQUE,
  event_id TEXT,
  status TEXT NOT NULL,
  band TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reconciliations_status ON reconciliations(status);
