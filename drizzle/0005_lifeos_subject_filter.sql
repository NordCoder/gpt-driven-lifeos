-- Exact subject lookup for task and journal records.
CREATE INDEX lifeos_records_subject ON lifeos_records(kind,json_extract(data_json,'$.subject_id'),archived_at,id);
