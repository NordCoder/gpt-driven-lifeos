# LifeOS Stage 04 — Personal Workspace v0.4.0

## Scope

Existing private Site `/lifeos`; same 18 entity kinds, same ten LifeOS and thirteen Telegram tools, same D1 tables, same flags and dependencies. Core/MCP build IDs `lifeos-core-0.4.0-stage04`, `lifeos-mcp-0.4.0-stage04`. Stage 04 adds data-only presets, two optional list filters, relative date filters, plan selection and currency-aware display/input. No automatic seeding, imports, external API calls, calendar sync, recurring task generation, scheduled automations, or LLM calls by the Site. Source candidate, not deployed.

## Built-in presets

| Route | Preset | Content |
|---|---|---|
| `#today` | Сегодня | current DailyPlan, tasks selected in it in plan order, today's deadlines, overdue tasks, today's events, pending captures |
| `#week` | Неделя | WeeklyPlan with exact Monday start, selected tasks in plan order, week deadlines/events, active goals |
| `#projects` | Проекты | Areas, Goals, Projects, progress, project board, open tasks |
| `#routines` | Рутины | active count, today's count, all routines, calendar of next dates |
| `#study` | Учёба | explicit collection choice; generic table, optional ratio chart/deadline calendar/area tasks |
| `#finance` | Финансы | expenses and income this month, expense category and day charts, all expenses/income in selected currency |
| `#journal` | Дневник | dated original entries and decisions |
| `#reviews` | Обзоры | daily/weekly/monthly reviews, decisions and metrics with units |
| `#inbox` | Входящие | pending and processed captures, original text |

Existing Home, Tasks, Calendar, Collections, All Data, Audit, area pages and custom pages remain. Each preset is generated from `lifeos/ui/presets.mjs`; save as page through the existing `WorkspacePage` editor to produce an independently editable configuration. This is a new record only on explicit save. Built-in presets are fixed templates; their saved copies are editable in browser or via `lifeos_update`. The finance currency and study collection chooser are session-local; saved pages retain the selected literal currency filter/collection ID. Reloading the browser resets unsaved chooser state. No seed records; no creation of fake grades, amounts, tasks, personal context or events. Opening a view may generate normal read audit events, not record creation.

## Study

Use `+ Таблица предметов` for a prefilled **empty** Collection schema (`points`, `maximum`, `state`, `deadline`, `teacher`, `material`). Owner can edit fields before saving and choose an existing Area. No Area is automatically created. Return to Study and choose the actual collection from the selector; select by ID, never by title or guessed subject. Any existing Collection works, even if its field names differ. Only when `points` and `maximum` are both numbers does the view add a percent formula and chart (mean grouped by title; identical titles combine); zero/missing denominator gives null. A deadline calendar requires a `deadline` date field. Area tasks included only if collection has explicit area link. Empty field definitions remain valid generic schema. With 40 custom columns the ratio column is omitted to respect column limits. No specialized Gradebook.

## Plan views and list extensions

`lifeos_list` and `/api/lifeos/v1/list` retain previous semantics and add optional filters:

- `{kind:'DailyPlan', plan_date:'2026-12-06', full:true}` matches exact `data.date` (or `data.week_start` for `WeeklyPlan`). Any other kind or invalid date rejected.
- `{kind:'Task', plan_id:'los_<32 hex>', full:true}` restricts to task IDs of an existing, non-archived DailyPlan or WeeklyPlan. Invalid ID/kind/archived plan rejected. Default excludes archived tasks; `include_archived:true` still works when explicit. Returned order remains ID/cursor order, not plan order. Query uses a bound JSON array, not arbitrary SQL. Normal result and audit limits apply.
- New declarative page source `{kind:'Task',plan_scope:'daily'}` or `'weekly'` is browser-only shorthand: resolves local today or Monday via `plan_date`, then uses `plan_id`. Cannot mix with other source fields. UI preserves stored task ID order, reports plan status (including draft/closed), displays absent plan explicitly, and warns if linked tasks are missing. No synthetic plan or task creation on read. The plan task list does not show a misleading create button; add tasks through Tasks and edit plan selection. Plan forms allow multi-select from up to 250 loaded tasks; existing selected IDs outside the list remain visible, and additional tasks can be assigned by GPT using their actual IDs. Multi-select preserves original order for retained IDs, appending newly selected ones. No automatic planning or Todoist projection yet. WeeklyPlan values not on Monday remain accessible in All Data; weekly preset only uses Monday. Browser timezone local, no server-wide timezone choice. Separate reads are not one atomic multi-record snapshot.

## Relative date filters and money

Additional filter operators `today`, `before_today`, `this_week`, `week_start`, `this_month` take no `value`. Evaluated at render/refresh on browser local date; only ISO date/date-time values accepted. Date-only values preserved. Week Mon–Sun; month local calendar month; no midnight background refresh. Do not treat all due tasks as planned. Persisting a layout with relative filters preserves dynamic behavior, not a hardcoded date.

`money` column format applies to `data.amount_minor` and `data.currency`. Finance starts with RUB as an explicit adjustable UI default. Set an uppercase three-letter code, choose Apply; no mixed-currency totals, no FX. Cards/charts with direct `data.amount_minor` require existing exact `data.currency` filter, labels formatted in major units using browser Intl currency rules. Unknown codes may use browser default precision; ISO registry verification is not implemented. Money editor accepts positive decimal major units (comma or dot), validates currency precision, converts with BigInt exact integer arithmetic into safe integer minor units. No automatic conversion on currency change. GPT API remains `amount_minor` integer; no schema change. Currency amounts in default views are display formatting, not changes to stored data. Aggregates use JS numbers, not ledger-grade arbitrary precision; normal bounded personal finance use only. Missing monetary aggregates show —, not zero. Mixed Metric units not summed in presets.

## Limits and safety

All edits still go through audited owner-only Core, revision and mutation keys; no additional write operations or new SQL migration. Existing limits (250 loaded records per source, pagination, 40 chart groups, 12 blocks, 16 KiB data) apply. Totals and charts explicitly warn on incomplete data. Browser plan lookup uses exact date and bounded membership rather than unfiltered Task list. No hard deletion, no permission weakening, no secrets in UI. Prior limitations and unresolved ingress risk remain. The original Telegram implementation is unchanged. The new asset `/lifeos/assets/presets.mjs` follows same owner/CSP/no-store rules. Work must validate real Sites authenticated module load.
