-- Delivery state only. The subscription endpoint is encrypted by the Worker.
CREATE TABLE lifeos_push_devices (
  id TEXT PRIMARY KEY NOT NULL,
  owner_hash TEXT NOT NULL,
  sealed_endpoint TEXT NOT NULL,
  last_due INTEGER NOT NULL
) STRICT;
--> statement-breakpoint
-- A single durable signal shared by timer and HTTP isolates.
CREATE TABLE lifeos_reminder_timer (
  id INTEGER PRIMARY KEY CHECK (id=1),
  identity_hash TEXT NOT NULL,
  last_tick INTEGER NOT NULL,
  apple_issued_at INTEGER,
  sealed_apple_auth TEXT
) STRICT;
--> statement-breakpoint
CREATE INDEX lifeos_reminder_times ON lifeos_records(area_id,unixepoch(json_extract(data_json,'$.scheduled_at')))
WHERE kind='Task' AND archived_at IS NULL AND json_extract(data_json,'$.scheduled_has_time')=1;
