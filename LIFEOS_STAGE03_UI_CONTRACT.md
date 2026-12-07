# LifeOS Stage 03 — UI Framework v0.3.0

## Access and boundaries

Existing private Site, `/lifeos` (or `/lifeos/`). Telegram UI `/` and existing `/admin` / `/mcp` remain unchanged. Set `LIFEOS_ENABLED=1` and `LIFEOS_UI_ENABLED=1` after acceptance. `LIFEOS_MCP_ENABLED=1` separately controls the same ten tools. No extra DB, migration, package or service. All data operations use the existing audited Core API. Static shell/assets do not access data and are not invocation audit events. Authenticated owner-only assets, no-store, CSP, no external scripts/styles/fonts, no browser token storage. Never inject real owner IDs in client code. Only test fixtures inject synthetic identities.

## Workspace

Built-in routes: `#home`, `#tasks`, `#calendar`, `#collections`, `#records`, `#audit`, `#area:<id>`, `#collection:<id>`, `#page:<id>`. Dashboard, task checkboxes, status board, monthly calendar (one start/due date per item), collection table, all-record editor, audit list, areas and dynamic pages. All records can be created through the record editor; archive/restore and history available. No seed data or actual personal records. Calendar shows browser-local timestamps and preserves date-only strings; it is not Google Calendar sync. Stage 04 supplies actual workspace presets. Quick capture stores original body with optional title; no automatic AI classification in the Site.

## Page entity / MCP

New 18th record kind `WorkspacePage`: title + optional data.description + required data.layout (array, max 12 blocks). Optional normal area/project relations. Create/update/archive/restore using the existing tools, not special tools. Whole layout array replacement is revision-controlled, audited, and idempotent under existing rules. Old system types and database tables preserved. Use `lifeos_schema` to discover compact contract, and `lifeos_get` to read current page revision before update. `lifeos_create`/`lifeos_update` accept `data` or `data_json`. New `lifeos_status` version 0.3.0 and `mcp_build_id=lifeos-mcp-0.3.0-stage03`. Existing 23 tool names preserved.

Example `lifeos_create` arguments (fictional data, replace IDs with verified actual IDs):

```json
{
  "mutation_key": "create_study_page_001",
  "kind": "WorkspacePage",
  "title": "Учёба",
  "data": {
    "layout": [
      {
        "key": "subjects", "type": "table", "title": "Предметы", "span": 2,
        "source": {"kind": "CollectionRecord", "collection_id": "los_00000000000000000000000000000001"},
        "columns": [
          {"field": "title", "label": "Предмет", "width": 200},
          {"field": "data.points", "label": "Баллы"},
          {"field": "calc.ratio", "label": "Прогресс", "format": "progress"},
          {"field": "data.state", "label": "Статус", "format": "badge"}
        ],
        "formulas": [{"key": "ratio", "label": "Прогресс", "op": "percent", "left": "data.points", "right": "data.maximum"}],
        "sort": {"field": "data.points", "direction": "desc"}
      },
      {
        "key": "tasks", "type": "list", "title": "Задачи", "span": 1,
        "source": {"kind": "Task"},
        "filters": [{"field": "data.status", "op": "neq", "value": "done"}]
      }
    ]
  }
}
```

A source Collection must exist, with actual `points`, `maximum`, `state` fields, before using that example. The example task block is global unless explicitly scoped by `area_id` or `project_id`.

### Blocks

- Common: unique `key` matching `^[a-z][a-z0-9_]{0,39}$`, `type`, `title`, optional `span` 1 or 2 (default 2).
- `text`: only common fields and `text` (plain text, max 4000 chars).
- Other blocks require `source`: `kind` (existing system kind other than WorkspacePage), optional `area_id`, `project_id`, `collection_id`, `query` (literal title substring). `collection_id` required only for CollectionRecord. References validated by Core. All active records from selected source, excluding archived. A block never issues arbitrary SQL or network requests.
- `table`: optional `columns` array, up to 41 unique field paths; `label`, `format` (`plain`, `badge`, `percent`, `progress`), `width` (80–600 px hint). Absent/empty columns use source schema. `sort` {field,direction asc/desc}; `filters` (AND, max 12) {field,op,value}; `group_by` optional. Local search and sorting, 25 rows/page; edit opens generic typed form. `+ Представление` on collection creates a saved page from table. Table data and page config are separate. Changing a view doesn't change records.
- `list`: title/date/status, task checkbox (writes status/completed_at); local search and incremental display.
- `board`: `group_by` required, lanes based on existing values, click card to edit status; no drag/drop yet.
- `calendar`: `date_field` required; monthly view with prev/next/today. No multi-day spans or timezone override yet.
- `cards`: `aggregation` count(default)/sum/avg; non-count requires `value_field`. One aggregate value per block.
- `chart`: `group_by` or `date_field` required, aggregation as above, `chart_type` bar/line (default bar); first 40 sorted groups displayed, with warning if truncated, accessible numeric details. Direct monetary amount sums/averages require exact currency filter, shown in minor units. Never sum mixed currencies. Metric values with different units need explicit filters.
- Field paths: `title`, `created_at`, `updated_at`, `data.<stable field key>`, `calc.<formula key>`. Unknown/missing values display empty; collection data field validation remains authoritative. Filters: eq, neq, contains, gte, lte, empty, not_empty. Empty/not_empty omit value; other operators take scalar value. String contains is case-insensitive; eq/neq exact. Comparisons only same data type. Missing values last when sorting.
- `formulas` max 8; `{key,label,op,left,right}`, operand finite number or existing non-calculated field path. add, subtract, multiply, divide, percent (=left/right*100). Missing/non-number or zero divisor yields null. No executable expressions, formula chaining, arbitrary JavaScript, or persistence of derived values. Formulas are per view, not stored collection fields. Percent/progress formats use 0–100 convention.

## Limits and safety

MVP fetches up to 250 full records / up to 20 backend pages per source, with deduplicated requests during a refresh. If cursor remains, renders explicit partial coverage notice: filters, aggregates, sorting cover loaded subset only. No silent complete-total claims. Server-side pagination remains available to GPT. UI reloads on navigation and explicit refresh, no live subscriptions. Config editor supports guided add-block/add-field and JSON advanced settings; no drag/drop full Notion-style builder. Page configurations are validated and saved through Core, and can be created by GPT. Collection schema changes are additive; existing key/type/choices cannot be removed or retyped. No destructive data migration. Data text displayed with textContent, links limited to safe http/https, no HTML injection. On revision conflict refresh before new changes. On unknown outcome, no auto retry; browser offers exact same in-memory mutation key/args with explicit user action. Reload loses that pending in-memory state; reconcile record/history/audit before resubmitting. Site does not store raw request bodies. Existing accepted Sites ingress risk remains, not reclassified as verified.
