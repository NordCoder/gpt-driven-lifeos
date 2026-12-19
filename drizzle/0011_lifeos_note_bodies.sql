-- Apply as one batch with writes paused. Body version N is valid through
-- the revision preceding the next version, including folder-only changes.
CREATE TABLE lifeos_note_bodies (
  note_id TEXT NOT NULL REFERENCES lifeos_records(id),
  revision INTEGER NOT NULL CHECK(revision>0),
  body BLOB NOT NULL,
  sha256 TEXT CHECK(sha256 IS NULL OR length(sha256)=64),
  PRIMARY KEY(note_id,revision)
) STRICT;
--> statement-breakpoint
-- SQLite has no portable SHA-256. Legacy hashes are derived from the exact
-- immutable bytes. All subsequent versions store the digest at publication.
INSERT INTO lifeos_note_bodies(note_id,revision,body)
SELECT record_id,revision,CAST(coalesce(json_extract(after_json,'$.data.body'),'') AS BLOB)
FROM lifeos_changes WHERE json_extract(after_json,'$.kind')='JournalEntry';
--> statement-breakpoint
INSERT INTO lifeos_note_bodies(note_id,revision,body)
SELECT id,revision,CAST(coalesce(json_extract(data_json,'$.body'),'') AS BLOB)
FROM lifeos_records WHERE kind='JournalEntry'
ON CONFLICT(note_id,revision) DO UPDATE SET body=CASE WHEN body=excluded.body THEN body ELSE NULL END;
--> statement-breakpoint
UPDATE lifeos_changes SET before_json=json_remove(before_json,'$.data.body'),
 after_json=json_remove(after_json,'$.data.body') WHERE json_extract(after_json,'$.kind')='JournalEntry';
--> statement-breakpoint
-- Folder operations never change the body. Ungrouped versions cover these revisions.
UPDATE lifeos_change_groups SET changes_json=(
 SELECT json_group_array(json_remove(value,'$.before.data.body','$.after.data.body'))
 FROM json_each(changes_json)
) WHERE EXISTS(SELECT 1 FROM json_each(changes_json) WHERE json_extract(value,'$.after.kind')='JournalEntry');
--> statement-breakpoint
UPDATE lifeos_records SET data_json=json_remove(data_json,'$.body') WHERE kind='JournalEntry';
--> statement-breakpoint
-- Reject stale workers attempting to restore the previous inline layout.
ALTER TABLE lifeos_records ADD COLUMN note_payload_guard INTEGER GENERATED ALWAYS AS
  (CASE WHEN kind='JournalEntry' THEN json_type(data_json,'$.body') IS NULL ELSE 1 END)
  VIRTUAL CHECK(note_payload_guard=1);
--> statement-breakpoint
CREATE TABLE lifeos_note_edits (
 edit_id TEXT PRIMARY KEY NOT NULL,
 note_id TEXT NOT NULL REFERENCES lifeos_records(id),
 base_revision INTEGER NOT NULL,
 total_bytes INTEGER NOT NULL CHECK(total_bytes>=0),
 sha256 TEXT NOT NULL,
 received INTEGER NOT NULL DEFAULT 0 CHECK(received BETWEEN 0 AND total_bytes),
 expires_at INTEGER NOT NULL,
 channel TEXT NOT NULL,
 last_request_id TEXT NOT NULL REFERENCES lifeos_requests(id)
) STRICT;
--> statement-breakpoint
CREATE TABLE lifeos_note_chunks (
 edit_id TEXT NOT NULL REFERENCES lifeos_note_edits(edit_id) ON DELETE CASCADE,
 offset_bytes INTEGER NOT NULL,
 chunk BLOB NOT NULL,
 PRIMARY KEY(edit_id,offset_bytes)
) STRICT;
--> statement-breakpoint
CREATE TABLE lifeos_note_receipts (
 mutation_key TEXT PRIMARY KEY NOT NULL REFERENCES lifeos_mutation_keys(mutation_key),
 intent_hash TEXT NOT NULL,
 note_id TEXT NOT NULL REFERENCES lifeos_records(id),
 result_json TEXT NOT NULL CHECK(json_valid(result_json))
) STRICT;
