# Subject Notes Cleanup

This operation is for a reviewed cleanup of the legacy notes column in the subject collection. It has not been run against production data.

## Preview

Use the existing owner-authenticated, CSRF-protected LifeOS web API. The request is audited like other LifeOS calls.

```http
POST /api/lifeos/v1/subject_notes_cleanup
Content-Type: application/json

{"collection_id":"los_<selected collection id>"}
```

Omitting `mode` means `dry_run`. The preview accepts only a Collection titled `Предметы` whose `area_id` points to an Area titled `Учёба` or `Study`. It reports the collection revision, row count, count of rows with the candidate field and a SHA-256 snapshot hash over matching row revisions and values. The snapshot hash is sensitive; keep it within the owner-authorized session and do not add it to logs or messages.

The operation proceeds only when exactly one notes candidate exists. A candidate must be a text field with key `notes` or label `Notes`, `Note`, `Заметки`, `Заметка`, or `Примечания` (case-insensitive). Review that the collection, field key, row counts and executable flag match the intended target. No values or row contents are returned by the preview.

## Reviewed Apply

Only after reviewing the exact dry-run response, submit the same collection and the returned values:

```http
POST /api/lifeos/v1/subject_notes_cleanup
Content-Type: application/json

{
  "mode":"apply",
  "collection_id":"los_<same collection id>",
  "field_key":"<preview field_key>",
  "expected_schema_revision":1,
  "expected_row_count":12,
  "snapshot_hash":"<preview snapshot_hash>",
  "mutation_key":"subject_notes_cleanup_<unique stable key>"
}
```

Replace every example with the reviewed preview values. Apply fails closed if the area, schema, field, row set, row revisions or any field value changed. It is limited to at most 49 rows containing the field, 1,000 total rows, and a bounded atomic history group. It removes that field from the Collection schema and from every matching active or archived subject row. A single audited mutation group records before/after snapshots, and the same mutation key and arguments replay the receipt.

Apply does not execute automatically, and no production invocation is part of this change. If the preview is ambiguous or exceeds limits, stop; do not use ordinary Collection schema updates to force removal.
