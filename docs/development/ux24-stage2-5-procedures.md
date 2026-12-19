# UX 2.4 — procedures for stages II–V

Companion to [the acceptance registry](ux24-acceptance.md) and [Stage I procedures](ux24-stage1-procedures.md). These are planned reproducible checks, **not acceptance results**. The registry remains canonical for priority, expected outcome, current desktop/touch/Core/persistence status and evidence. The edge column identifies verification risks rather than claiming a defect exists; known gaps are explicitly named. For each case record any discovered defect, reproduction and fix/test commit during its assigned stage.

Use only synthetic fixtures. For writes capture IDs, revisions, relations and mutation receipts, then reload/reread. Where supported controls are missing, record an actual defect and implement in the assigned stage; do not bypass the missing UI to claim acceptance. For unsupported operations document the approved behavior explicitly.

## TASK

**Shared preconditions:** Existing synthetic Task; use distinct IDs, baseline revision and relations. Prepare Inbox, project/area/subject fixtures and an independent deadline/scheduled date where relevant.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| TASK-001 | Open each named source; add unique task; save, reread and reload its source. | Empty source, explicit override, filtered view. |
| TASK-002 | Open inspector; replace title; save; reread same ID. | Blank/long title, same title as another. |
| TASK-003 | Edit description with two paragraphs; save and reopen. | Empty description, line breaks and markup as text. |
| TASK-004 | Select a nondefault supported status; save and inspect list membership. | Unknown status, done/canceled semantics. |
| TASK-005 | Set priority then clear it; save/reload each. | Default priority and highest supported value. |
| TASK-006 | Add two labels, repeat one, remove one; reread. | Whitespace, case normalization, empty label. |
| TASK-007 | Set deadline on scheduled task, clear it; confirm scheduled date unchanged. | Past deadline, all-day deadline. |
| TASK-008 | Set planned day and clock time separately, then clear. | Midnight, time-zone offset and no explicit time. |
| TASK-009 | Choose supported recurrence; complete occurrence; count successors. | Repeat on month boundary, retry receipt. |
| TASK-010 | Enter unsupported recurrence; attempt save; read previous state. | Invalid syntax, unsupported interval, no mutation. |
| TASK-011 | Move task from project A to B; reopen both lists. | Section from A and area mismatch. |
| TASK-012 | Remove project relation; open Inbox and prior project; reread. | Area/subject still present; define Inbox semantics. |
| TASK-013 | Move task to other Area; verify intended related project/section policy. | Conflicting linked project, explicit null. |
| TASK-014 | Move task between subject rows; verify relations and both views. | Missing/archived subject and cross-area scope. |
| TASK-015 | Change parent scope with an old section assigned; verify new legal section or null. | No silent task disappearance; legacy invalid reference. |
| TASK-016 | Open same task by ID from list, Today, Week, Calendar, subject, search and dashboard; edit once per surface. | Archived or partial source, different display of same ID. |
| TASK-017 | Click completion circle; check immediate UI then confirmed status/receipt. | Delayed or rejected request; no success before confirmation. |
| TASK-018 | Open Completed; reopen task; verify active membership. | Original section archived, task no date. |
| TASK-019 | Archive equivalent fixture from row menu, inspector and Week. | Cancel archive if confirmation exists; related subtasks. |
| TASK-020 | Open Archive; restore exact task; confirm original scope and revision. | Missing destination, archived section/project. |
| TASK-021 | Complete then Undo; inject competing revision before Undo. | Conflicting update must not be overwritten. |
| TASK-022 | Archive then Undo; inject competing revision. | Duplicate undo, stale revision, original relations. |
| TASK-023 | Complete repeating task with delayed/lost receipt; retry; count successor IDs. | No duplicate occurrence, partial failure reported. |
| TASK-024 | Cancel task via status control; inspect active/completed/filter visibility; edit status again. | Canceled is not necessarily completed. |
| TASK-025 | Create in empty list and filtered list; verify visible result or clear explanation. | Task outside filter should not seem lost. |
| TASK-026 | Create two identical titles; edit/archive one by its ID; compare the other. | Search, menu and row identity. |
| TASK-027 | Save long Unicode title and markup-like description; reread and inspect rendering. | Length validation and escaping; no executable markup. |
| TASK-028 | Create with title only; read stored defaults and view membership. | No date/project/label/status override, no stale context. |
| TASK-029 | Edit two records sequentially without saving first; reopen each draft. | Draft isolation across project scopes and reload policy. |

## SEC

**Shared preconditions:** Two project sections, global unsectioned tasks and area/subject fixtures; record each root/descendant ID and position.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| SEC-001 | Create named sections in global and project lists; save; verify scope_type/scope_id after reload. | Same name in different scopes. |
| SEC-002 | Open section actions; rename in place; save; compare same section ID and tasks. | Collapsed and long lists; retry receipt. |
| SEC-003 | Rename then Cancel; reread section and task revisions. | Escape, empty draft, no mutation. |
| SEC-004 | Collapse section, invoke Rename, edit and save. | Section should stay collapsed if supported. |
| SEC-005 | Open area/subject task list; create/rename supported scoped section. | Unsupported scope must be explained, not silently global. |
| SEC-006 | Seed equal and missing positions; move section up/down; reload order. | First/last disabled; stable ties. |
| SEC-007 | Drag root before/after another in same section; reload positions. | Adjacent, same target, first/last. |
| SEC-008 | Move root from A to B via menu/drag; compare membership and ID. | B empty or collapsed. |
| SEC-009 | Move named → unsectioned → named; reread section_id. | Legacy text section and explicit null. |
| SEC-010 | Use touch drag and accessible menu on equivalent records; compare outcome. | No hover; scroll versus drag gesture. |
| SEC-011 | Move parent root with children; compare all parent links and scopes. | Children not duplicated or orphaned. |
| SEC-012 | Archive empty section through visible UI; inspect archive/restore. | Known gap at baseline: archive action absent; no task mutations. |
| SEC-013 | Archive nonempty section only after explicit strategy; inspect all former members. | Default preserve tasks in unsectioned group; no silent cascade. |
| SEC-014 | Seed legacy section names and duplicate records; run supported conversion; inspect IDs. | Partial conversion/retry and idempotence. |
| SEC-015 | Apply filter or simulate partial query; attempt reorder. | Disable unsafe operation with visible reason. |
| SEC-016 | Move task to empty/collapsed destination using menu or drag. | Destination discoverable without auto expansion. |
| SEC-017 | Seed dense/equal ranks; reorder with injected mid-operation failure; reread all positions. | Report exact committed moves; retry no duplicate. |
| SEC-018 | Seed task with archived/missing section; open list and edit/move. | Task must remain discoverable; safe remediation. |

## SUB

**Shared preconditions:** A parent, two children and nested descendant; capture tree IDs and Core relations.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| SUB-001 | Add child from parent menu; save; read parent_id and scope. | Parent in section or project. |
| SUB-002 | Add grandchild from child; reload hierarchy. | Depth limits and long labels. |
| SUB-003 | Collapse/unfold tree via touch and keyboard; inspect hidden descendants. | Focus when parent closes; no hover dependency. |
| SUB-004 | Open child inspector; edit title/description; compare parent revision. | Sibling with identical title. |
| SUB-005 | Complete parent; read entire tree and completion receipt. | Mixed completed descendants; partial failure not hidden. |
| SUB-006 | Reopen/Undo completed tree; verify precise changed members. | Concurrent descendant update and prior done state. |
| SUB-007 | Archive parent; inspect descendants and archive view. | Preserve data; define cascade versus independent visibility. |
| SUB-008 | Restore archived parent; inspect descendants and relations. | Child separately archived. |
| SUB-009 | Move child to other parent; try move parent into own descendant. | Reject cycles and cross-scope mismatch. |
| SUB-010 | Remove parent link via supported action; check root section/rank. | Archived former parent; no lost task. |
| SUB-011 | Move parent to new scope; verify every child relation and scope policy. | Incompatible section and subject. |
| SUB-012 | Seed orphan/cycle in synthetic imported data; open and recover safely. | No infinite render or silently omitted records. |

## FILTER

**Shared preconditions:** Task set with controlled titles, labels, dates, status, priority, two projects; use saved-filter preferences.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| FILTER-001 | Search title and supported description text; clear; compare IDs. | Unicode/case/empty query. |
| FILTER-002 | Select each exact label/project/status/priority filter; compare expected IDs. | Similar label names and no project. |
| FILTER-003 | Apply multiple filters plus date; remove one at a time. | AND/OR semantics and reset. |
| FILTER-004 | Seed overdue, scheduled today and deadline today; use each filter. | Date boundaries; no conflating planned/deadline. |
| FILTER-005 | Save filter, rename, delete; reload each stage. | Duplicate name, empty query, cancel. |
| FILTER-006 | Pin and unpin saved filter; inspect nav and persistence. | No record favorite conflation. |
| FILTER-007 | Apply same filter from sidebar, Browse and palette; compare results. | Cold catalog, mobile touch. |
| FILTER-008 | Archive project or remove label referenced by saved filter; apply. | Visible missing reference rather than broaden silently. |
| FILTER-009 | Filter to no results; simulate partial list; inspect explanation. | Empty DB versus unknown completeness. |
| FILTER-010 | Save filter, reload and use separate browser context; compare scope. | Local-only preference must be disclosed. |

## TODAY

**Shared preconditions:** Freeze fixture clock or use local calendarBounds; seed distinct due/scheduled combinations, one event and an empty day.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| TODAY-001 | Open Today with due-only task; compare membership. | Due today but planned another day. |
| TODAY-002 | Open Today with scheduled-only task; compare membership. | Explicit time vs all-day. |
| TODAY-003 | Open Today with both dates today; count task ID occurrences. | No duplicate action/row. |
| TODAY-004 | Seed overdue deadline; open Today; inspect overdue indication. | Overdue planned date separate. |
| TODAY-005 | Seed yesterday scheduled date without due date; inspect overdue policy. | Don't invent overdue deadline. |
| TODAY-006 | Open Today's event list and an empty day; verify clear actions. | Multi-day event and no tasks. |
| TODAY-007 | Use Add task from Today; save; read scheduled date/has_time. | Explicit deadline override, local noon. |
| TODAY-008 | Move task to future scheduled day; refresh Today and destination. | Due today may still keep task visible. |
| TODAY-009 | Complete/archive/reopen/undo and refresh each. | Same ID; uncertain receipt and conflict. |
| TODAY-010 | Filter by task/event text; clear; compare both groups. | No cross-view filter leakage. |

## WEEK

**Shared preconditions:** Current week with scheduled tasks, explicit times, unscheduled task and other-date task; track due dates and revisions.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| WEEK-001 | Navigate previous/current/next week including Dec→Jan; compare dates. | Week start convention, DST. |
| WEEK-002 | Use per-day Add task for all seven dates; save/reread. | Empty day, date overrides. |
| WEEK-003 | Move task between days via pointer and touch; inspect date after reload. | Drag from scrolled container; accessible alternative. |
| WEEK-004 | Move scheduled task into Unscheduled then back; reread. | Deadline retained; explicit time policy. |
| WEEK-005 | Move timed task with project, labels, deadline; compare untouched fields. | DST date, no implicit deadline change. |
| WEEK-006 | Group/search backlog by project; clear; compare IDs. | Unassigned projects, missing refs. |
| WEEK-007 | Open Other dates; move selected task to current week. | Past/future weeks, partial list. |
| WEEK-008 | Select several tasks; batch schedule; inject one rejection. | Report per-record success/failure; no silent partial commit. |
| WEEK-009 | Toggle day/week on mobile; check seven columns on desktop. | Short and ultrawide viewport. |
| WEEK-010 | Scroll horizontally to last day; use Add task. | No page overflow or clipped action. |
| WEEK-011 | Delay move response; observe projection; release response; reread. | No misleading confirmed state; no obsolete Saving label. |
| WEEK-012 | Inject stale revision on move; confirm rollback to last confirmed day. | Concurrent update must not be overwritten. |
| WEEK-013 | Commit move but lose response; retry same mutation key and args. | Exactly one revision increment. |
| WEEK-014 | Begin drag then cancel; compare Core requests and UI. | Pointer/touch cancellation. |
| WEEK-015 | Seed high count and paginated/partial list; inspect warnings and ordering affordance. | No false complete totals. |

## CAL

**Shared preconditions:** Seed timed and all-day tasks, deadline-only tasks and events across adjacent dates; use known timezone.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| CAL-001 | Select date; switch Month→Week→Day and back; compare anchor. | Month edge and selected date outside current month. |
| CAL-002 | Navigate Dec/Jan and month transitions; compare header/grid. | Leap day and DST. |
| CAL-003 | Toggle each layer independently; compare rendered IDs. | Tasks with both dates; event-only. |
| CAL-004 | Click selected day Add; choose task without time; save; read date. | No due_date unless explicit. |
| CAL-005 | Click hourly slot; add task; save; inspect planned time. | DST ambiguous or unavailable wall time. |
| CAL-006 | Choose deadline-only task; save and verify scheduled_at absent. | All-day deadline not automatically scheduled. |
| CAL-007 | Edit deadline, then clear; verify schedule unchanged. | Past and future deadline. |
| CAL-008 | Move/edit planned time; compare deadline before/after. | Explicit time and all-day conversion. |
| CAL-009 | Create event with valid start/end; reload entry. | End before start, required fields. |
| CAL-010 | Edit event fields, move date, archive; verify each. | Cross-midnight and related area/project. |
| CAL-011 | Create multi-day and midnight-spanning events; inspect views. | End-exclusive display convention; DST. |
| CAL-012 | Seed overlapping records; inspect labels/click targets. | Dense day, narrow screen. |
| CAL-013 | Complete/archive task via calendar inspector; reread and refresh. | Task with both layers; same ID. |
| CAL-014 | Move task between dates via drag and accessible alternative. | Cancel drag, time preservation. |
| CAL-015 | Run in DST timezone; use skipped/repeated hour and boundary dates. | Reject or explicitly resolve invalid wall time. |
| CAL-016 | Scroll hourly grid; verify all-day band reachable. | Short mobile viewport. |
| CAL-017 | Seed busy month; open overflow/agenda; scroll on mobile. | No horizontal document overflow; hidden entries discoverable. |
| CAL-018 | Apply local filter and switch all modes; compare filtered IDs. | Clear and no leakage across routes. |
| CAL-019 | Update date through MCP/Core; refresh Calendar; inspect new placement. | Revision ordering and cache. |

## SPACE

**Shared preconditions:** Synthetic Area, Project, Goal and WorkspacePage with independent and linked variants; baseline child IDs and scope.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| SPACE-001 | Create Area, edit title/description, archive; reread each. | Empty and populated Area, cancel. |
| SPACE-002 | Change explicit Area view tasks/study/finance while keeping title. | Nonmatching name and linked collection. |
| SPACE-003 | Create Project, edit fields, archive; verify nav and Core. | Independent and linked goal. |
| SPACE-004 | Create Goal, edit progress, archive; verify hierarchy. | Independent vs area-linked. |
| SPACE-005 | Create independent Project, attach Goal, detach; reload. | Goal in another Area; scope policy. |
| SPACE-006 | Move Goal/Project between Areas; inspect both trees and persisted relations. | Conflicting children/old scope. |
| SPACE-007 | Set and clear progress/target date; reread and render. | 0, 100, invalid percent, timezone. |
| SPACE-008 | Pin/unpin each Area/Project/Goal/Page; verify sidebar and Browse. | Archived favorites and refresh. |
| SPACE-009 | Archive Area with children; inspect every child ID and discoverability. | Explicit non-cascading behavior; no hidden loss. |
| SPACE-010 | Archive Project with unfinished tasks; choose supported preserve/reassign strategy. | No implicit destructive cascade. |
| SPACE-011 | Restore archived non-task record from UI; inspect original links. | Missing parent or archived related record. |
| SPACE-012 | Attempt cross-area incompatible refs; archive linked record; reload. | Validation error or explicit unavailable placeholder. |
| SPACE-013 | Open empty Area/Project/Goal; inspect actionable create controls. | No fake children; correct context. |
| SPACE-014 | Create from each context; assert confirmed new record appears without manual refresh. | Slow catalog and filter state. |

## STUDY

**Shared preconditions:** Study Area with subject collection and rows; tasks/notes linked to subject; snapshot points and relations.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| STUDY-001 | Create Area in study mode; choose existing or create subject collection. | Multiple candidates require explicit choice. |
| STUDY-002 | Add subject, rename, reload accordion. | Stable row ID and duplicate titles. |
| STUDY-003 | Edit points/max/status/deadline/teacher/material URL; reread. | Zero, decimal, empty optional field. |
| STUDY-004 | Submit invalid numbers or unsafe link; confirm rejection and unchanged record. | Max < points policy; script URL. |
| STUDY-005 | Archive/restore subject; inspect linked tasks/notes and visibility. | No orphaned data loss. |
| STUDY-006 | Add task and note within subject; read subject_id/area_id. | Unsupported kind receives no subject relation. |
| STUDY-007 | Edit subject task then complete; verify subject and global views. | Done task visibility policy. |
| STUDY-008 | Move task to other subject; verify relations and both panels. | Different area/project, explicit clearing. |
| STUDY-009 | Expand several panels and expand/collapse all; inspect controls. | Empty subjects and nested scrollers. |
| STUDY-010 | Delay two independent subject reads, fail one, retry; collapse before response. | No stale panel update or global failure. |
| STUDY-011 | Rename Area and collection without changing explicit study mode; reload. | Legacy inference with explicit override. |
| STUDY-012 | Search for study row; open correct row editor, not forced subject view. | Same row title in another collection. |
| STUDY-013 | Simulate partial subject list or missing collection/archived page; inspect warning. | Usable remaining panels and recovery action. |
| STUDY-014 | Write grades/note through MCP; refresh UI; compare exact ID/revision. | No stale cached values. |

## COL

**Shared preconditions:** A Collection with stable keys and representative typed rows; snapshot schema and row data before every change.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| COL-001 | Create schema with supported field types; save and open row editor. | Invalid type or duplicate key. |
| COL-002 | Rename and edit description from collection page; reload. | Known baseline gap: collection edit action absent. |
| COL-003 | Add a field; read existing row values before/after. | New required field and default policy. |
| COL-004 | Change field label only; compare stable key and data. | Duplicate display labels distinct keys. |
| COL-005 | Remove field after explicit impact warning; compare remaining schema and values. | Cancel must retain all values; preserve unless specified. |
| COL-006 | Change field type; validate existing rows; apply or reject. | Incompatible text→number; no silent coercion. |
| COL-007 | Create row with required fields; reread exact collection_id/data. | Missing required value. |
| COL-008 | Edit representative value of every supported field type; save/reload. | Null vs empty, invalid number/date. |
| COL-009 | Search/sort rows; compare order and IDs. | Duplicate values, nulls, partial rows. |
| COL-010 | Archive and restore row; inspect same ID and schema. | Missing or archived collection. |
| COL-011 | Archive collection with rows; restore; compare every member. | Explicit cascade policy; no loss. |
| COL-012 | Open wide/long table on touch; reach last column and row action. | Contained scroll; long field labels. |
| COL-013 | Submit invalid schema or duplicate key; compare prior record. | Definite rejection; retain draft and current schema. |
| COL-014 | Create collection through MCP; refresh UI; open and inspect fields. | Partial catalog and delayed refresh. |

## BUILD

**Shared preconditions:** WorkspacePage with representative sources and stable block keys; use synthetic layout and query fixtures.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| BUILD-001 | Create Page from empty layout and template; save/reload. | Cancel template replacement; no implicit home flag. |
| BUILD-002 | Add each supported block type; configure valid source; preview. | Empty source and text-only block. |
| BUILD-003 | Select each block, edit title/config, remove; compare keys. | No unintentional mutation of other block. |
| BUILD-004 | Reorder blocks via drag and accessible controls; save/reload. | First/last, touch, cancel. |
| BUILD-005 | Switch span one/two columns; inspect preview and page. | Mobile single-column behavior. |
| BUILD-006 | Configure each source kind and valid scope; compare preview rows. | Missing relation, incompatible kind, explicit null. |
| BUILD-007 | Set filter/sort/group/column/formula/aggregation; verify results against fixture. | Null values, invalid formula, partial count. |
| BUILD-008 | Open preview; inspect network requests; cancel. | Read-only preview must not mutate source records. |
| BUILD-009 | Inject invalid/partial/error source; inspect block-level warning. | Healthy blocks unaffected, no fabricated total. |
| BUILD-010 | Save layout; reload; compare stable keys and config JSON. | No-op save, stale revision. |
| BUILD-011 | Edit draft and replace template; cancel; reopen original layout. | No write during draft. |
| BUILD-012 | Load layout history and restore selected draft; save using current revision. | Concurrent change; historical revision cannot overwrite. |
| BUILD-013 | Set/unset home flag; create multiple flags; inspect deterministic recovery. | Partial catalog cannot infer unique home. |
| BUILD-014 | Attach and detach page to Area; inspect area and standalone page. | Archived page, foreign Area. |
| BUILD-015 | Operate each applicable builder control in touch context; save/cancel. | Long selects, short viewport, rotation. |
| BUILD-016 | Render all supported blocks on mobile and interact with records. | Contained overflow and read-only unsupported actions. |
| BUILD-017 | Update layout through MCP; refresh and compare keys and rendered blocks. | Old cached query, revision order. |

## OTHER

**Shared preconditions:** Synthetic record of requested kind; use separate read-only provider fixtures and preserve owner/security policy.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| OTHER-001 | Create/edit Journal entry, change date, filter, archive, restore. | Multiline body, timezone, empty date. |
| OTHER-002 | Create/edit Income/Expense; verify minor units and currency; reject invalid amount. | Decimal precision, unsupported currency, negative value policy. |
| OTHER-003 | Seed several currencies; inspect totals/grouping. | No implicit FX rate or sum across currencies. |
| OTHER-004 | Create/edit Metric and inspect visualization. | Missing observations and mixed units. |
| OTHER-005 | Create/edit Routine; trigger supported next occurrence; inspect linked task. | Retry, duplicate occurrence, disabled routine. |
| OTHER-006 | Create/edit/approve/close DailyPlan; verify state and tasks. | Duplicate date and invalid state transition. |
| OTHER-007 | Create/edit/approve/close WeeklyPlan; verify state and tasks. | Week boundary, duplicate plan. |
| OTHER-008 | Create/edit/read Review and Decision; inspect linked records. | Missing reference and multiline text. |
| OTHER-009 | Seed multi-page Activity; paginate and open active/archived record. | Missing record and immutable audit trail. |
| OTHER-010 | Inspect IntegrationState and operation history; verify no unauthorized write action. | Provider unavailable, uncertain result. |
| OTHER-011 | Inspect successful/partial/failed AutomationRun; verify truthful state. | No fictitious execution or retry that invokes provider. |
| OTHER-012 | Enumerate all schema kinds; map UI create/edit/read/archive capabilities; record decision. | GPT-only versus read-only provider; no arbitrary CRUD. |

## SAVE

**Shared preconditions:** Fixture request interception and Core snapshots; record exact request payloads, revisions, response and UI state.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| SAVE-001 | Hold create/update response; attempt repeat interaction; release; verify one logical mutation. | Responsive close policy; no premature success. |
| SAVE-002 | Commit request then replace/drop receipt; retry; compare exact args/key and revision. | Reload uncertainty separate; no duplicate. |
| SAVE-003 | Return definite rejection; verify draft and last confirmed state retained. | Validation versus transport unknown. |
| SAVE-004 | Edit same record from two contexts; save stale revision second. | Conflict surfaced, no overwrite. |
| SAVE-005 | Double click/tap Save/Create; count requests and stored IDs. | Same key if retried; no second logical creation. |
| SAVE-006 | Navigate away during mutation; release receipt; return/refresh active view. | No stale route hijack; correct state. |
| SAVE-007 | Commit with lost receipt; reload; follow reconciliation path. | Persisted operation identity or explicit limitation. |
| SAVE-008 | Hold older list, apply newer mutation/refresh, release old list. | Revision monotonic, no stale overwrite. |
| SAVE-009 | Expire auth or inject 401/403; attempt save; inspect state. | No success or secret disclosure. |
| SAVE-010 | Start refresh then fail; compare last confirmed snapshot. | Cold failure separate; retry visible. |
| SAVE-011 | Start two independent mutations with unknown receipts; retry each. | Distinct keys and recovery state. |
| SAVE-012 | Inject failure in multi-step operation after first commit; inspect records and receipts. | Exactly reported partial commit, safe retry. |

## SYNC

**Shared preconditions:** Independent browser contexts with isolated storage, same synthetic Core; capture IDs, revisions and MCP receipts.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| SYNC-001 | Create on desktop; refresh touch context; edit; reread desktop. | Cache and stale catalog. |
| SYNC-002 | Create on mobile; refresh desktop; archive; reread mobile. | Scope and archive recovery. |
| SYNC-003 | Create through MCP; edit via UI; read via MCP. | Same ID and expected revision. |
| SYNC-004 | Archive/restore via MCP; refresh UI each step. | Stale detail route and archived links. |
| SYNC-005 | Open same revision in both contexts; save competing updates. | CAS conflict, preserve unsaved draft. |
| SYNC-006 | Pin/unpin entity in one context; refresh other navigation. | Local filters versus persisted record favorite. |
| SYNC-007 | Edit collection row/page layout in one client; refresh other; compare data. | Stable keys, partial source. |
| SYNC-008 | Run existing owner, Telegram read-only and tool-count tests. | 13 Telegram / 17 LifeOS tools; no writes to Telegram. |

## EDGE

**Shared preconditions:** Use isolated synthetic fixtures at stated sizes and conditions; capture observations and exact evidence, not merely screenshots.

| ID | Concrete actions | Boundary / defect risk |
| --- | --- | --- |
| EDGE-001 | Start with empty DB; navigate and create first supported records. | No assumptions about preseeded Area/project. |
| EDGE-002 | Seed 1, 50, 250 and >250 records; inspect pagination and warnings. | No false totals or invisible records. |
| EDGE-003 | Seed dozens of sections and deep task tree; navigate/reorder safely. | Dense ranks, bounded render, no orphan. |
| EDGE-004 | Use long/Unicode/duplicate/HTML-like titles; edit and search by ID. | Escaped text and length validation. |
| EDGE-005 | Open missing/archived/wrong-kind refs and malformed IDs/route. | Recover without stale creation scope. |
| EDGE-006 | Seed long table and max supported dashboard blocks; inspect interaction. | Partial source and mobile scroll. |
| EDGE-007 | Run key workflows at 1280×720,1440×900,1920×1080,3440×1440 with keyboard-only. | Focus, menu bounds, planner and reading widths. |
| EDGE-008 | Run touch workflows at 768×1024,1024×768 and rotate. | No hover reliance; compact rail labels. |
| EDGE-009 | Run key workflows at 360×640,390×844,430×932 in actual touch contexts. | Short sheet, long menu, no document overflow. |
| EDGE-010 | Execute WebKit subset plus physical-device checklist. | Emulation cannot verify OS keyboard, chrome, safe areas, native IME. |
| EDGE-011 | Enable reduced motion; inspect focus order, labels, contrast and targets. | Screen reader and keyboard-only, not just automated attributes. |
| EDGE-012 | Measure cold/cache interactions with realistic fixture counts; capture timings. | No invented timings; distinguish cache and network. |
| EDGE-013 | Run canonical Node24, build, Worker/runtime, browser suites and artifact checks; verify exact SHA. | No publication or main merge without owner approval. |
