-- Additive LifeOS MVP. Never changes Telegram tables or rows.
CREATE TABLE lifeos_requests (
  id TEXT PRIMARY KEY NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN ('web','mcp')),
  operation TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  outcome TEXT NOT NULL CHECK(outcome IN ('started','ok','error','replayed')),
  target_id TEXT,
  result_count INTEGER CHECK(result_count IS NULL OR result_count>=0),
  target_ids_json TEXT CHECK(target_ids_json IS NULL OR (json_valid(target_ids_json) AND json_type(target_ids_json)='array')),
  error_code TEXT
) STRICT;
--> statement-breakpoint
CREATE TABLE lifeos_records (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 300),
  data_json TEXT NOT NULL CHECK(json_valid(data_json) AND json_type(data_json)='object' AND length(CAST(data_json AS BLOB))<=16384),
  area_id TEXT REFERENCES lifeos_records(id),
  project_id TEXT REFERENCES lifeos_records(id),
  collection_id TEXT REFERENCES lifeos_records(id),
  revision INTEGER NOT NULL CHECK(revision>=1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  last_request_id TEXT NOT NULL REFERENCES lifeos_requests(id),
  CHECK((kind='CollectionRecord' AND collection_id IS NOT NULL) OR (kind<>'CollectionRecord' AND collection_id IS NULL))
) STRICT;
--> statement-breakpoint
CREATE INDEX lifeos_records_kind ON lifeos_records(kind,archived_at,id);
--> statement-breakpoint
CREATE INDEX lifeos_records_area ON lifeos_records(area_id,archived_at,id);
--> statement-breakpoint
CREATE INDEX lifeos_records_project ON lifeos_records(project_id,archived_at,id);
--> statement-breakpoint
CREATE INDEX lifeos_records_collection ON lifeos_records(collection_id,archived_at,id);
--> statement-breakpoint
CREATE INDEX lifeos_requests_time ON lifeos_requests(started_at,id);
--> statement-breakpoint
CREATE TABLE lifeos_changes (
  request_id TEXT PRIMARY KEY NOT NULL REFERENCES lifeos_requests(id),
  mutation_key TEXT NOT NULL UNIQUE,
  intent_hash TEXT NOT NULL,
  record_id TEXT NOT NULL REFERENCES lifeos_records(id),
  revision INTEGER NOT NULL,
  before_json TEXT CHECK(before_json IS NULL OR json_valid(before_json)),
  after_json TEXT NOT NULL CHECK(json_valid(after_json)),
  created_at TEXT NOT NULL,
  UNIQUE(record_id,revision)
) STRICT;
--> statement-breakpoint
CREATE UNIQUE INDEX lifeos_daily_plan_date ON lifeos_records(json_extract(data_json,'$.date')) WHERE kind='DailyPlan' AND archived_at IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX lifeos_weekly_plan_date ON lifeos_records(json_extract(data_json,'$.week_start')) WHERE kind='WeeklyPlan' AND archived_at IS NULL;
