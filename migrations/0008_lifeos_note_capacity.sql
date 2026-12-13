-- Notes alone receive a 48 KiB encoded data budget. Preserve all records,
-- receipts, attachment metadata and existing foreign keys in one transaction.
CREATE TABLE lifeos_records_note_v3 (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL CHECK(length(title)>=1 AND ((kind='Task' AND length(CAST(json_quote(title) AS BLOB))<=32768) OR (kind<>'Task' AND length(title)<=300))),
  data_json TEXT NOT NULL CHECK(json_valid(data_json) AND json_type(data_json)='object' AND length(CAST(data_json AS BLOB))<=CASE WHEN kind='JournalEntry' THEN 49152 ELSE 16384 END),
  area_id TEXT REFERENCES lifeos_records_note_v3(id),
  project_id TEXT REFERENCES lifeos_records_note_v3(id),
  collection_id TEXT REFERENCES lifeos_records_note_v3(id),
  revision INTEGER NOT NULL CHECK(revision>=1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  last_request_id TEXT NOT NULL REFERENCES lifeos_requests(id),
  CHECK((kind='CollectionRecord' AND collection_id IS NOT NULL) OR (kind<>'CollectionRecord' AND collection_id IS NULL))
) STRICT;
--> statement-breakpoint
INSERT INTO lifeos_records_note_v3(id,kind,title,data_json,area_id,project_id,collection_id,revision,created_at,updated_at,archived_at,last_request_id)
SELECT id,kind,title,data_json,area_id,project_id,collection_id,revision,created_at,updated_at,archived_at,last_request_id FROM lifeos_records;
--> statement-breakpoint
CREATE TABLE lifeos_changes_note_v3 (
  request_id TEXT PRIMARY KEY NOT NULL REFERENCES lifeos_requests(id),
  mutation_key TEXT NOT NULL UNIQUE,
  intent_hash TEXT NOT NULL,
  record_id TEXT NOT NULL REFERENCES lifeos_records_note_v3(id),
  revision INTEGER NOT NULL,
  before_json TEXT CHECK(before_json IS NULL OR json_valid(before_json)),
  after_json TEXT NOT NULL CHECK(json_valid(after_json)),
  created_at TEXT NOT NULL,
  UNIQUE(record_id,revision)
) STRICT;
--> statement-breakpoint
INSERT INTO lifeos_changes_note_v3(request_id,mutation_key,intent_hash,record_id,revision,before_json,after_json,created_at)
SELECT request_id,mutation_key,intent_hash,record_id,revision,before_json,after_json,created_at FROM lifeos_changes;
--> statement-breakpoint
CREATE TABLE lifeos_attachments_note_v3 (
  id TEXT PRIMARY KEY NOT NULL,
  record_id TEXT NOT NULL REFERENCES lifeos_records_note_v3(id),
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
INSERT INTO lifeos_attachments_note_v3 SELECT * FROM lifeos_attachments;
--> statement-breakpoint
DROP TABLE lifeos_attachments;
--> statement-breakpoint
DROP TABLE lifeos_changes;
--> statement-breakpoint
DROP TABLE lifeos_records;
--> statement-breakpoint
ALTER TABLE lifeos_records_note_v3 RENAME TO lifeos_records;
--> statement-breakpoint
ALTER TABLE lifeos_changes_note_v3 RENAME TO lifeos_changes;
--> statement-breakpoint
ALTER TABLE lifeos_attachments_note_v3 RENAME TO lifeos_attachments;
--> statement-breakpoint
CREATE INDEX lifeos_records_kind ON lifeos_records(kind,archived_at,id);
--> statement-breakpoint
CREATE INDEX lifeos_records_area ON lifeos_records(area_id,archived_at,id);
--> statement-breakpoint
CREATE INDEX lifeos_records_project ON lifeos_records(project_id,archived_at,id);
--> statement-breakpoint
CREATE INDEX lifeos_records_collection ON lifeos_records(collection_id,archived_at,id);
--> statement-breakpoint
CREATE UNIQUE INDEX lifeos_daily_plan_date ON lifeos_records(json_extract(data_json,'$.date')) WHERE kind='DailyPlan' AND archived_at IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX lifeos_weekly_plan_date ON lifeos_records(json_extract(data_json,'$.week_start')) WHERE kind='WeeklyPlan' AND archived_at IS NULL;
--> statement-breakpoint
CREATE INDEX lifeos_records_subject ON lifeos_records(kind,json_extract(data_json,'$.subject_id'),archived_at,id);
--> statement-breakpoint
CREATE INDEX lifeos_attachments_owner ON lifeos_attachments(record_id,state,id);
--> statement-breakpoint
CREATE INDEX lifeos_attachments_gc ON lifeos_attachments(state,updated_at);
