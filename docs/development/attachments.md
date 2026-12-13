# Private attachments

Local adapter only. Sites supports a logical R2 binding, currently unset here.
No bucket, routes, migration or public URLs are provisioned by this change.
The Miniflare workerd test covers conditional creation, checksum validation,
readback and deletion on a local R2 binding. Hosted R2 remains unverified.

## Proposed D1 lifecycle

- Keep an immutable server-generated `los_` file ID, original validated name,
  declared MIME for display only, byte count, SHA-256, state, revision and
  timestamps in an attachment table. Derive the R2 key from the ID alone.
  A unique link per file and record allows reuse across tasks, areas, projects
  and journal entries. Replacing content always creates another file ID.
- The Worker must authenticate the owner and authorize the linked record on
  every operation. Load metadata from D1. Never accept a raw object key or
  lifecycle state from the request. Apply upload quotas and concurrency limits.
  The adapter verifies 1 byte to 4 MiB in memory per object before storage
  or delivery. Always download as private binary, including HTML and SVG.
  Treat downloaded files as untrusted even after integrity verification.
- Reserve a pending row and intent hash under a unique mutation key in D1.
  Retry an ambiguous PUT with the same key, ID and bytes. A conditional create
  collision requires full size and checksum verification. After confirmation,
  atomically check the reservation revision and destination record, create
  the link, mark ready and write the receipt. Replay a matching receipt after
  response loss. A different intent with the same key is a conflict.
- Remove links transactionally. A cleanup job claims expired pending rows
  and unlinked ready rows by revision after a grace period, rechecking links
  and upload leases. Once deleting, prohibit new links. Retry object deletion,
  then persist a tombstone. Reconcile stale objects against tombstones to
  catch late uploads. Quarantine missing or mismatched ready objects.
- Back up D1 and a manifest of immutable object IDs and hashes together.
  Retain referenced bytes through the backup window. Verify restore hashes
  before publishing links. Export Markdown alongside an ID-based file tree
  and metadata manifest, never using raw display names as paths.
