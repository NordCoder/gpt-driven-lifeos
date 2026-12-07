# LifeOS Core 0.1.0 — MVP API

## Scope

Stage 01 adds a durable data core to the existing private Site, not a second application. The original Telegram module, MCP tool catalog (13), D1 binding, Site identity, PDF build, coordinator and access policy remain unchanged. The LifeOS module has its own status/build ID. Stage 02 exposes the same service through MCP; Stage 03 adds the configurable UI. No external API synchronization, agent runtime, dedicated Gradebook, formula interpreter, file storage, or scheduled jobs in Stage 01.

## Storage

Use the already bound `TELEGRAM_COORDINATOR` D1 database. Migration `0003_lifeos_core` creates only three namespaced tables and indexes:

- `lifeos_records`: stable IDs (`los_` + 32 lowercase hex digits), kind, title, validated JSON payload, optional area/project/collection references, revision, timestamps and archive state.
- `lifeos_requests`: one durable entry for each authorized LifeOS service invocation after activation, including channel, operation, timestamps, outcome, error code and target ID(s)/result count where available. `started` means the outcome is not established, not successful or failed. No raw request bodies or secrets in this log. Failed authentication and disabled/missing DB cases cannot write a request entry; they return an explicit error. Reads fail closed if audit cannot be persisted.
- `lifeos_changes`: atomic mutation receipts and before/after record snapshots (including user record data; private, not a second current state). `mutation_key` uniquely identifies a logical mutation; `request_id` identifies an invocation. Query history to reconstruct differences. The actual change and successful request log are committed in the same D1 batch transaction. An interrupted or uncertain attempt must not be blindly repeated with a new key.

No hard delete in the MVP. Archive/restore preserves history and IDs; archived parents remain valid historical references, no automatic cascade. Archived collections remain readable but their records cannot be created/edited/restored until the collection is restored (record archive is still permitted). Access permissions for Telegram do not grant writes to Telegram; LifeOS writes are limited to its own tables.

## Authentication and transport

Explicit opt-in: `LIFEOS_ENABLED=1`; default is disabled. Reuses existing server owner guard and accepted ingress mode. Since LifeOS can store more sensitive data, owner must accept this scope before production activation. No new credentials, no public API.

Browser endpoint: `POST /api/lifeos/v1/{operation}`. Require actual owner-authenticated Site ingress, same-origin `Origin`, `X-LifeOS-Client: 1`, `Content-Type: application/json`, and same-origin `Sec-Fetch-Site` if present. No query string. Use `credentials: 'same-origin'` in the future UI; never construct or spoof identity headers in browser code. Use `POST` even for reads to keep arguments out of URLs. No CORS. Response `Cache-Control: no-store`; errors never include SQL, stack traces or raw environment data.

Example from an authorized same-origin browser (synthetic only):

```js
async function lifeos(operation, args = {}) {
  const response = await fetch('/api/lifeos/v1/' + operation, {
    method: 'POST', credentials: 'same-origin',
    headers: {'Content-Type': 'application/json', 'X-LifeOS-Client': '1'},
    body: JSON.stringify(args)
  });
  return await response.json();
}
await lifeos('status');
```

Internal Stage 02 extension point: `executeLifeOS({request, env, channel:'mcp', operation, loadArgs:()=>args})` from `lifeos/service.mjs`. It performs owner authorization and audit; do not bypass it by calling the raw store. The browser guard is transport-specific; the MCP transport must validate JSON-RPC request and tool arguments in addition to this boundary. Actual MCP registration is deliberately deferred.

## Operations

All responses carry `status` and invocation `request_id`. An error is `{status:'error',request_id,error:{code,field?}}` (no exception text). Mutation responses add `record`, `mutation_request_id`, `replayed`; repeat with identical `mutation_key`, operation and JSON semantics to retrieve the committed original receipt. A different intent with the same key returns `IDEMPOTENCY_CONFLICT`. `OUTCOME_UNKNOWN` requires checking history/record/receipt before making a new logical mutation. Retrying exactly the same mutation key after reconciliation is safe from duplicates; successful receipt is historical, not necessarily the latest record. Revision conflict requires re-read and a newly authorized intent with a new mutation key.

| Operation | Arguments | Result |
|---|---|---|
| `status` | `{}` | version, build_id, schema_version, ready, operations |
| `schema` | `{}` | machine-readable system schemas, allowed custom types, limits |
| `get` | `{id}` | record including archived record |
| `list` | `{kind?, area_id?, project_id?, collection_id?, include_archived?, query?, cursor?, limit?, full?}` | items, next_cursor |
| `create` | `{mutation_key, kind, title, data?, area_id?, project_id?, collection_id?}` | record and receipt |
| `update` | `{mutation_key, id, expected_revision, title?, data?, area_id?, project_id?}` | record and receipt |
| `archive` | `{mutation_key, id, expected_revision}` | archived record |
| `restore` | `{mutation_key, id, expected_revision}` | restored record |
| `audit` | `{limit?, cursor?, target_id?, outcome?}` | latest invocation metadata, next_cursor |
| `history` | `{id, limit?, cursor?}` | record revisions and exact before/after snapshots |

`update` merges top-level data fields, never replaces the whole payload implicitly. Null clears optional values. Title, kind, collection membership semantics: title mutable, kind and collection membership immutable. Revision increments on each accepted mutation. `expected_revision` mandatory for update/archive/restore. `mutation_key` 8–100 ASCII letters/digits/underscore/hyphen, e.g. `crypto.randomUUID()`.

`list` returns metadata by default; `full:true` includes data. The query is a literal case-sensitive title substring, not full-text search. Filters are ANDed; archived excluded by default. Cursor is last returned ID, order by ID; no snapshot guarantee during concurrent updates. `audit` ordered by invocation time descending then ID, cursor `ISO_TIMESTAMP|req_...`, `history` ordered by revision descending, cursor integer. Return at most 50 records and ~112 KiB serialized items per page; follow cursor even if fewer than requested. HTTP body <=64 KiB, record JSON <=16 KiB UTF-8. Larger documents belong in Drive (future integration), not the record payload.

## Record types (17 logical types)

| Kind | Main fields (inside `data`) |
|---|---|
| Area | status, description, notes |
| Goal | status, progress 0–100, target_date, description, notes |
| Project | status, goal_id, progress, target_date, description, notes |
| Task | status, priority, due_date, scheduled_at, completed_at, estimate_minutes, routine_id, description, notes |
| Routine | status, cadence, next_date, description, notes |
| DailyPlan | date (required), status, task_ids, notes |
| WeeklyPlan | week_start (required), status, task_ids, goal_ids, notes |
| JournalEntry | date, body (both required) |
| Expense / Income | amount_minor, currency, date (required); category, notes |
| Metric | date, value (required); unit, notes |
| Review | period_start, period_end, body (required); period |
| Decision | date, body (required); status |
| Capture | body (required); status, source, source_ref |
| Event | start (required); end, notes, source_ref |
| Collection | fields (required), description |
| CollectionRecord | fields as defined by its collection; collection_id in record envelope required |

Dates `YYYY-MM-DD`; timestamps RFC3339 with explicit offset or Z and seconds. Use explicit dates from user/context; no implicit timezone calculation. Money stored as positive integer minor units with uppercase currency code (e.g. 850 RUB = 85000; currency exponent handled by callers). Daily/weekly plans allow one active plan per date/week_start; planning and recurrence logic deferred. `Task.status` enum `inbox|todo|doing|done|cancelled`; `completed_at` is an explicit field, not auto-generated. `Event` is a local model for future calendar views; no decision about ownership of external Calendar events is implied. `schema` gives precise field constraints and status options.

## User-defined collections

A Collection describes typed columns (not SQL identifiers). Create it with `data.fields`:

```json
{
  "kind": "Collection",
  "title": "Предметы",
  "mutation_key": "study_collection_001",
  "data": {
    "fields": [
      {"key":"points","label":"Баллы","type":"number"},
      {"key":"status","label":"Статус","type":"status","options":["В процессе","Зачёт"]},
      {"key":"deadline","label":"Дедлайн","type":"date"},
      {"key":"source","label":"Источник","type":"url"}
    ]
  }
}
```

Then create a CollectionRecord with `collection_id` returned by the first call, title e.g. `Базы данных`, `data` with `points`, `status`, etc. No hardcoded grades or subjects. Supported custom types: text, number, date, datetime, checkbox, select, status, multi_select, url, relation (required target entity kind), rating 1–10. All custom fields optional. Max 40 columns; stable ASCII keys, Unicode labels. Schema changes can add fields, relabel/reorder them, add/reorder options; cannot remove a key/option, change type or relation target in this phase. This keeps old values readable and allows validation without rewriting existing records. No dynamic SQL or formula execution. UI filters, formulas, computed views, charts and view presets are separate later stages.
