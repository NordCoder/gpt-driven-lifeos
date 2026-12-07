-- Add idempotent, auditable receipts for atomic task-tree changes.
CREATE TABLE lifeos_change_groups (
  request_id TEXT PRIMARY KEY NOT NULL REFERENCES lifeos_requests(id),
  mutation_key TEXT NOT NULL UNIQUE,
  intent_hash TEXT NOT NULL,
  changes_json TEXT NOT NULL CHECK(json_valid(changes_json) AND json_type(changes_json)='array'),
  created_at TEXT NOT NULL
) STRICT;
--> statement-breakpoint
CREATE TABLE lifeos_mutation_keys (
  mutation_key TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL UNIQUE REFERENCES lifeos_requests(id)
) STRICT;
--> statement-breakpoint
INSERT INTO lifeos_mutation_keys(mutation_key,request_id) SELECT mutation_key,request_id FROM lifeos_changes;
