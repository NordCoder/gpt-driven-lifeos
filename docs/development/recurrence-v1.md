# Recurrence v1 — implementation checkpoint

Domain engine and strict RU/EN clause parser implemented and covered by the C3 acceptance matrix plus lifecycle arithmetic tests. Not connected to create/update/complete yet. Legacy repeat text and existing UI behavior remain unchanged.

## Next gate: atomic completion in Core

The existing client sequence creates a successor before complete_tree. A deterministic mutation key prevents an identical replay from duplicating the successor, but cannot atomically guarantee that the old task completed. Do not extend that two-write sequence for v1.

Proposed additive structured Task field recurrence (validated object, version 1) with canonical rule and human-readable repeat derived on display. A separate string is not authoritative. No existing records rewritten; the schema validator must check the same domain rule as the parser. D1 stores record data as JSON, so no table migration is anticipated for this field; review actual schema/tool compatibility before changing the contract.

For new recurrence records, prefer extending the existing complete_tree transaction over adding a new public tool:
- Compute the next occurrence in Core using one captured server completion instant, stored anchor and zone; a receipt replay returns the prior committed result, not a recalculation.
- Preserve fixed due_date. Exhaustion completes without successor; invalid/DST ambiguous rule rejects before any writes. Keep legacy repeatDates behavior untouched for old records.
- Choose and document root/subtree policy. Existing tree completion completes descendants; no silently duplicated subtree. Handle recurrent descendants explicitly before enabling creation.
- New occurrence ID derived deterministically from the root and revision (domain-separated hash). Validate inherited scope, parent and section with existing guards. Use one D1 batch, including successor creation and group receipt. Confirm topology and revision CAS for every member; receipt failure must roll back all writes.
- Restore must archive the newly created successor atomically with restoration of the original group, only if successor revision is unchanged. Current restore_tree assumes each change has a before record; history, activity and restore must deliberately handle creation snapshots and conflict rules before activation. No fake undo.
- Test lost receipt, concurrent completion, replay after midnight, revision changes, archived section, moved parent, expired rule, deadline preservation, DST gap/fold, descendant policy and restore conflicts in synthetic D1/Worker; then integrate composer and property editing. No changes to API operations, Telegram, production or main in this checkpoint.

## Scope of current grammar

C3 prepared cases cover daily/weekly/monthly/yearly, weekday sets, business days (Mon–Fri only), weekends, integer intervals, quarterly, explicit day-of-month lists, monthly ordinal weekday/business day, start/until, common time, completion-relative and elapsed hours/minutes. Strict unsupported combinations remain literal. Named annual lists, every N business days, bounded duration and mixed per-day times are not enabled. The C2 extended one-off grammar remains a separate delivery item. This is not a claim of full Todoist grammar parity.
