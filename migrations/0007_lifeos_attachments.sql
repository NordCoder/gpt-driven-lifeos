-- Metadata only. File content is held by a separately authorized R2 binding.
CREATE TABLE lifeos_attachments (
  id TEXT PRIMARY KEY NOT NULL,
  record_id TEXT NOT NULL REFERENCES lifeos_records(id),
  owner_revision INTEGER NOT NULL CHECK(owner_revision >= 1),
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 4194304),
  sha256 TEXT NOT NULL CHECK(length(sha256)=64),
  state TEXT NOT NULL CHECK(state IN ('pending','ready','deleting','deleted')),
  revision INTEGER NOT NULL CHECK(revision>=1),
  upload_key TEXT NOT NULL UNIQUE REFERENCES lifeos_mutation_keys(mutation_key),
  intent_hash TEXT NOT NULL,
  removal_key TEXT UNIQUE REFERENCES lifeos_mutation_keys(mutation_key),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
--> statement-breakpoint
CREATE INDEX lifeos_attachments_owner ON lifeos_attachments(record_id,state,id);
--> statement-breakpoint
CREATE INDEX lifeos_attachments_gc ON lifeos_attachments(state,updated_at);
