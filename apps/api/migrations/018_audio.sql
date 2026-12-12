CREATE TABLE IF NOT EXISTS audio_sources (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL DEFAULT 'main',
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'microphone',
  device_ref TEXT,
  camera_id INTEGER,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audio_sessions (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL DEFAULT 'main',
  source_id TEXT NOT NULL,
  camera_id INTEGER,
  zone_id TEXT,
  t0_wall_ms INTEGER NOT NULL,
  t1_wall_ms INTEGER,
  wav_key TEXT,
  duration_ms INTEGER,
  bytes INTEGER,
  status TEXT NOT NULL DEFAULT 'recording',
  consent TEXT NOT NULL DEFAULT 'policy',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audio_sessions_time ON audio_sessions(t0_wall_ms);

CREATE TABLE IF NOT EXISTS transcripts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  model TEXT,
  language TEXT,
  text TEXT NOT NULL,
  segments_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transcript_segments (
  id TEXT PRIMARY KEY,
  transcript_id TEXT NOT NULL,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL,
  text TEXT NOT NULL,
  speaker TEXT,
  confidence REAL
);

CREATE TABLE IF NOT EXISTS speaker_turns (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  speaker TEXT NOT NULL,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL,
  confidence REAL
);

CREATE TABLE IF NOT EXISTS dialogue_analyses (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  metrics_json TEXT,
  evidence_json TEXT,
  created_at TEXT NOT NULL
);
