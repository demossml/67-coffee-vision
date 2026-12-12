ALTER TABLE live_object_annotations ADD COLUMN width INTEGER;
ALTER TABLE live_object_annotations ADD COLUMN height INTEGER;
ALTER TABLE live_action_annotations ADD COLUMN materialized_video_id TEXT;
ALTER TABLE live_action_annotations ADD COLUMN materialized_capture_id TEXT;
ALTER TABLE live_action_annotations ADD COLUMN materialize_status TEXT NOT NULL DEFAULT 'pending';
CREATE INDEX IF NOT EXISTS idx_live_actions_materialize ON live_action_annotations(materialize_status);
