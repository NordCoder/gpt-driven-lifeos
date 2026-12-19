# LifeOS design system

## Tokens

The dark palette and accent choices are centralized in `lifeos/ui/shared/styles/tokens/`.

- `palette.css`: primitive color values, including alpha colors. These are compatibility values, not a recommended palette for new work.
- `theme.css`: semantic roles (canvas, surfaces, borders, text, accent, status and feature-specific roles).
- `spacing.css`: recurring spacing and radius scales.
- `typography.css`: UI font stack, sizes and weights.
- `elevation.css`: named shadow and stacking-level tokens.

Use semantic roles in new components. Add a semantic alias when a primitive has a meaningful UI role. Do not normalize distinct legacy colors until browser visual comparisons have been made. Component-specific geometry may remain local.

## Components and CSS

Shared `Button`, `IconButton` and `ButtonLink` cover actions and links. Buttons default to `type="button"`. Set `type="submit"` explicitly in forms. `SegmentedControl` uses one sliding indicator for mutually exclusive options. `AnimatedDisclosure` removes closed content from keyboard navigation immediately and releases clipping after expansion. Both respect reduced motion. Reuse `EmptyState`, `LoadingState`, `ErrorState` and `Icon` for their respective roles.

Use adjacent `*.module.css` files for new isolated component styles. Existing feature styles and ordered compatibility styles are composed by `scripts/lifeos-styles.mjs`; the exact rule order is intentionally preserved until individual pages are migrated. Compatibility files are not the target architecture. Delete superseded global selectors only after verifying all usages.

`scripts/lifeos-ui-build.mjs` compiles the React JS and CSS Modules together and appends the local CSS output to the ordered stylesheet. The public JS/CSS routes remain unchanged and no runtime style injection is needed.

## Current interaction patterns

These patterns describe the current workspace. The numbered UX sections below describe earlier rollout stages. For example, the Week board and Browse sheet in the UX 2.0 notes have since been replaced by a scrolling agenda and a full page.

| Surface | Interaction |
| --- | --- |
| Inbox, Week, Today, Favorites, Browse | Keep each unfiltered tab's scroll position in memory. Selecting the current tab returns to the top without a new history entry or fetch. Week retains its date range and closes Unscheduled on exit. |
| Bottom bar and segmented controls | Slide to preview. Change selection once on release inside the control. Release outside to cancel. A tap remains sufficient. On a segmented control, use Left, Right, Home and End with one Tab stop for the group. |
| Week and Calendar | A horizontal drag that has locked keeps tracking through vertical drift. The two adjacent periods are inert previews. The toolbar arrows remain available. |
| Week agenda | The pinned strip marks today separately from the visible day. During a swipe the incoming week starts at its first day below the strip. Keep the title at its current height. Other dates moves with the schedule. |
| Calendar and Quick Add | Use arrows to move by day or week, Home and End within the week, and Page Up and Page Down by month. In a picker, choose a focused day with Enter or Space and use Done to apply the edit. In Calendar, moving focus selects the day. More reveals the first hidden item and Escape returns to the month. |
| Search | The Browse field and compact toolbar open the same palette as Ctrl/Cmd+K. Right Alt+F is a desktop alternative. With an empty search and a creation shortcut selected, Left and Right cycle through the shortcuts. Text entry keeps native caret movement. |
| Task lists | Move between accessible rows with Up, Down, Home and End. Left focuses the check and Right focuses the title. Completing from the keyboard advances to the next available check. An inline editor returns focus to its opener when the user has stayed with the edit. |
| Task feedback | Checking a row and sending the request happen together. Confirmation and Undo wait for the receipt. Undo pauses while hovered, focused or hidden. Ctrl/Cmd+Z applies only to the current confirmed task action, outside editors, notes, menus and dialogs. A later notice or navigation retires the shortcut. |
| Mobile sheets | Pull the grip down to dismiss or move back up to cancel. Follow the pointer during a drag. Apply easing on return only. Keep an explicit close or cancel control. |

Check reduced motion during a gesture as well as on first load. Reduced transparency and increased contrast replace translucent navigation with solid surfaces. System color modes need a visible selection even when the OS replaces fills and shadows.

Use the available width and text size together for compact layouts. When four search categories no longer fit, one native picker uses the same selection and change handler. Quick actions and quick dates switch to two columns. The month toolbar can wrap while the seven day columns stay aligned. Check both regular and double text size at 320 CSS pixels, including a change while the search dialog is open.

The interaction references are Apple's guidance on [tabs](https://developer.apple.com/design/human-interface-guidelines/tab-bars), [sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [feedback](https://developer.apple.com/design/human-interface-guidelines/feedback), [typography](https://developer.apple.com/design/human-interface-guidelines/typography) and [motion](https://developer.apple.com/design/human-interface-guidelines/motion). LifeOS uses web controls. Emulation covers geometry and interaction logic. A physical iPhone is needed to evaluate PWA keyboard behavior and touch feel.

## Acceptance

- Compare desktop/mobile reference pages and interactions to the pre-refactor baseline.
- Swipe from the middle and end of a busy week into a short one. Check that the selected date and the vertical position of every day heading match the preview. At double text size, cross a year boundary and check that the strip stays in place.
- Verify theme, focus rings, overflow, responsive breakpoints, state colors and popovers in a real browser.
- Verify JS and CSS bundle output, CSP, owner-only assets and generated-artifact freshness.
- Confirm computed study progress color is rgb(240, 203, 127). DOM tests cover the semantic class and a token-contract test covers the original resolved color.
- Migrate remaining global styles and expand primitives as pages are decomposed; do not treat the compatibility cascade as final.

The CSS token extraction statically checked the original rule order and resolved declaration values. No runtime, browser, formatter or lint execution was performed during this phase.


## UX 2.0 — premium foundation

The workspace uses the same dark surfaces, large headings and navigation geometry for all accents. More → Accent color stores the choice in `lifeos.accent` on this device and updates other open tabs. Burgundy is the default. The former experiment switch has been retired.

Project and area appearances use the stable IDs in `lifeos/domain/appearance.mjs`. The picker groups 144 icons into 12 categories. Russian and English keywords, keyboard movement, touch targets and the glyphs themselves live in the UI. A custom icon color stays independent of the global accent.

Use `--color-accent` for text or icons, `--color-selection` for tinted rows and `--color-action-bg` with `--color-action-text` for primary actions and selected text in native fields. Leave system selection colors in place in forced colors mode. Each palette has a dedicated hover fill. Check the contrast of both fills against white. Priority, due date, danger, label and user-selected project colors have separate meanings and remain independent of the accent.

- Shell geometry and responsive navigation belong exclusively to `app/layout/shell-base.css`.
- Common control classes `add`, `cancel`, `danger-button`, `ghost-button` are owned by `shared/ui/controls.css`; the React Button primitive exposes these variants.
- `tokens/layout.css` owns page widths, touch targets and motion timings. Lists are bounded at 1000px, dashboard at 1440px, calendar at 1680px, journal at 860px; Week remains unrestricted.
- Mobile navigation shows Inbox, Week, Today, Favorites and Browse in that order. Where a floating add button is available, its actual size determines the scroll clearance and gap to Undo and Retry. Keep touch actions at least 44 CSS pixels across and 44 pixels high.
- Contrast tests check semantic text and label tokens on dark surfaces. Browser tests check three desktop and three mobile widths, seven columns on desktop and route access via Browse.

Scope: this is foundation only. Task rendering, user-defined label metadata, task completion transitions, global search, dynamic dashboards, advanced mobile dialogs, and remaining feature-specific legacy CSS belong to later stages. Existing storage contracts, migrations, MCP tools and Telegram admin are unchanged.


## UX 2.0 — task experience

- Canonical TaskRow uses a quiet regular-weight title, a priority-colored completion circle, optional date/label/status/repeat metadata, and a disclosure action menu. Scheduled dates and deadlines are independently visible.
- Label colors are deterministic presentation derived from existing comma-separated labels; no persistent label-color metadata is added in this phase.
- Task and section actions use a shared keyboard-focusable disclosure. Task list creation moves into the list; section rename and movement remain available.
- CompletionContext tracks checking and leaving phases separately from mutation journals. A click gives immediate visual feedback, confirmed mutations receive a short 180ms exit, and an error clears the phase. Reduced motion skips the exit delay. The existing recurrence, CAS and unknown-outcome retry protocol remains authoritative.
- Week and study retain their existing layouts and gain completion feedback. Task editor retains date parsing, drafts and existing fields; visual controls are restyled.
- Full optimistic removal and one-click undo of recurrent/tree completion are deliberately deferred: neither can be implemented safely as a local status toggle.


## UX 2.0 — navigation and domain

- Navigation offers Search (Ctrl/Cmd+K), Inbox, Today, Week, Calendar and Filters & Labels. The existing `#tasks` URL opens the filter view, not a separate ownership container.
- Sidebar areas expand into goals and projects, including projects linked indirectly via a goal. Independent projects remain visible. Favorites use optional boolean `data.favorite` on Area, Goal and Project; these are ordinary revisioned records, editable through the UI and existing MCP update tool. No new kind or SQL migration.
- Inbox shows unassigned tasks. The title scrolls under a translucent action row and gives way to a centered title. Task lists load all cursor pages, including filtered, scoped and archived lists. Mutation size limits remain independent.
- Folder disclosure changes only that branch. Selecting a folder chooses the destination for new notes. Search and tags filter the tree independently.
- Pages and Collections are retired from navigation and creation menus. Existing bookmarks, assigned layouts, archived data and study subjects remain usable.
- Goals have their own route; linked projects can be created from a goal and relationships can be edited by title. Area and project pages expose record editing. Existing project/goal area references are not rewritten.
- Search reads every task page and up to 250 records of each other supported kind. Titles take priority over other fields. The palette reports missing sources and partial results, including notes whose bodies were omitted.
- Catalog loading follows the navigation read budget below. A failed view refresh keeps the visible snapshot and offers a retry. The warning belongs to that snapshot and yields to actions for pending writes.


## UX 2.0 — planning experience

- Today groups overdue deadlines separately. Collapsing them leaves the current day accessible. Today and Overview show the next appointment times in order and mark flexible plans as All day. Missed times and deadlines keep their day labels. Week can omit the all-day marker because each scheduled task belongs to a day column.
- Week remains a full-width seven-lane board on desktop and vertical on mobile. Card priorities, deadlines, labels and repeat markers use semantic tokens. Backlog is collapsible and the keyboard date select remains available.
- Calendar has a compact shared date toolbar, independent Events/Deadlines/Scheduled layers, 42 local calendar cells, and a selected-day agenda. Mobile retains seven columns with markers rather than horizontally scrolling task previews. New records inherit the selected local day.
- The task editor separates Deadline and Scheduled. Moving a schedule keeps the previous local time and never changes the deadline. Date-specific draft keys prevent a draft from a different day overriding the selected day.
- The first calendar release displayed event start dates. The current interval display and layer controls are documented under UX 2.3 below.
- Week and calendar styling have canonical owners; obsolete compact-layout overrides are removed. CI emits a format-only diff on a formatting failure without committing or relaxing checks.


## UX 2.0 — dynamic workspace engine

- Existing WorkspacePage records now render under /lifeos#page:<id>. Pages index, sidebar and workspace search discover them; optional favorite pins a page. No retired frontend or duplicated storage.
- The seven validated block types render declaratively: table, list, board, calendar, chart, cards (aggregate metric), text. Blocks use the existing getValue/selectRows/groupRows/aggregate helpers and literal React text, never raw HTML or executable configuration. Tables open real records and use native progress; charts use bounded SVG with exact-value details; calendars expose a month grid and selected-day list.
- A visual block editor supports adding/removing/reordering, half/full width, title, source kind, collection, text, chart grouping and aggregate settings. Nine existing templates (excluding the dedicated Today and Week) are available. Advanced JSON retains complete contract including columns, filters, formulas and scoped sources. Validate before saving and again in Core. All edits use ordinary revision-checked record mutations and frozen retry keys.
- Optional show_on_home selects a custom Overview. If there are multiple assignments or page discovery is partial, show a warning and retain the standard Overview; no silent selection or automatic writes. An empty page is valid.
- Fetch sources independently, deduplicate identical source queries within a page, resolve daily/weekly plan membership by exact local date; reject ambiguous plans. Per-block failures and 250-record truncation are explicit, including incomplete aggregates. No implicit cross-currency totals.
- Confirmed edits patch observed block records; reload after writes, on route entry, focus and explicit Refresh. No WebSocket or polling. New scoped records may not satisfy custom filters, so no automatic inference of field defaults from filters. Board grouping is a view, not a drag-and-drop mutation surface.
- Optional favorite and show_on_home booleans extend the existing JSON schema without a migration. GPT uses the existing WorkspacePage create/update/list contracts. Full agent-oriented configuration documentation is the next stage.


## UX 2.0 — GPT-controlled workspace

- `lifeos_schema` exposes the machine-readable `workspace_contract` and an optional `preview` argument. The preview validates the entire proposed layout, verifies typed source references and computes per-block coverage using the same read/filter engine as the React view. The caller supplies the date and timezone explicitly.
- No new MCP tool, resource, migration, or external permission. Existing CRUD remains revision-checked; preview writes only invocation audit metadata, never records or mutations.
- Header Refresh workspace reloads the route and navigation; successful snapshots retain their last-refresh time. Window focus also refreshes all routes without polling.
- Activity labels Web / MCP use trusted request channels. MCP is a transport, not proof of a particular GPT model or human identity.
- Atomic task-tree complete/restore is still web-only; do not emulate it with a parent status change. Full layout replacement preserves unrelated blocks through read-modify-write.


## UX 2.0 — mobile experience

- Bottom navigation has direct Add task; Add record is in Browse. Browse is a grouped bottom sheet with favorites, areas, goals/projects, pages and remaining routes. It traps keyboard focus, restores the trigger on close, prevents background interaction and scrolling, supports Escape and backdrop dismissal.
- The mobile header exposes refresh and a collapsible local filter without removing global Search from Browse.
- Task editor uses a bottom sheet with explicit option names and in-flow full-width panels, a visible save action, native text editing, 44px minimum primary touch controls and 16px form inputs. Desktop popovers and date recognition logic remain intact. Generic record editor and AddMenu use the same mobile sheet behavior; pending/uncertain operations cannot be dismissed via Escape.
- Week remains a vertical seven-day planner on mobile, with a compact day jump strip. Mobile uses explicit date selection rather than drag handles; desktop drag-and-drop stays available. No gesture completes or deletes a record.
- Collection rows present labeled key/value fields on phones. Desktop retains its table presentation; wide dynamic tables/charts/boards remain independently scrollable.
- Viewport-fit, safe-area padding, reduced-motion rules and Chromium's interactive-widget resize hint are retained/used. Browser emulation is not a substitute for testing native iOS/Android keyboards and screen readers.


## UX 2.0 — final product polish

- Project header uses the neutral canvas; native progress reports manual vs derived estimates. Cancelled and archived tasks are excluded from derived completion, legacy done/completed states are recognized, and partial sources never yield a complete inferred percentage.
- Direct Quick Add inherits the active context. Scoped confirmed task edits remove moved tasks immediately. Overview links to Today. Linked spaces align with task rows; parent area opens when navigating to a linked goal/project. Desktop-only and mobile-only controls are separated.
- Generic route truncation is visible. All prior browser and runtime checks remain enabled; additional acceptance covers project progress, contextual quick add, neutral project header and mobile prefilled scheduling.
- Release remains a candidate until both quality and runtime jobs succeed for the exact revision. Deployment uses the verified artifact from that run, retaining the existing private Site, D1 and all 23 tools. No data migration is required by this UX change. Never deploy from a failed run.
- Outstanding limitations: bounded non-task sources (250 records per source), 12 dashboard blocks, declarative two-column layout, no real-time push, mobile native device/keyboard/screen-reader testing not performed; task-tree completion is web-only. The task-owner policy is presentation-level and does not migrate legacy records.


## UX 2.1 — stage I: visual foundation and navigation

- One neutral focus contract in foundation.css: keyboard-visible buttons/links keep their outline, text controls have a thin inset contour, composite search and highlighted task title own one shared focus contour. Remove conflicting legacy focus rules; keep native date/select behavior and mobile input sizing.
- Header no longer links directly to Telegram settings; More retains the existing /admin route. Desktop sidebar removes Add task, using global Add record. Mobile direct task creation remains reachable through the bottom bar.
- Areas and independent Projects are disclosure groups; linked projects and goals appear inside their area. Goals are not a global navigation entry (or favorite shortcut). Legacy #areas, #projects and #goals routes remain supported, and old records are not rewritten. Existing page favorites remain available. On narrow desktop the group opens an adjacent panel.
- Date colors follow Todoist's documented five temporal categories using the pre-v2 LifeOS palette (not a verified exact copy of Todoist dark-theme hex codes). Today green, tomorrow amber, two to seven days violet, overdue deadline red, later neutral. Past planned dates remain neutral rather than falsely reporting missed deadlines. The task row removes the redundant Scheduled prefix; distinct icons and accessible titles retain meaning.
- Stage II will replace weekly movement and backlog behavior; Stage III addresses Inbox consistency; Stage IV revises Area/Study and goal constraints; Stage V profiles latency.


## UX 2.1 — stage II: weekly planning

- Week is a seven-column desktop board; only scheduled_at controls placement. Deadline-only tasks remain in Unscheduled, with a separate collapsible Other dates section for tasks planned outside the displayed week.
- Unscheduled includes open tasks from all projects and Inbox, with a project filter. At 1800px and wider the panel sits beside the seven lanes; smaller widths retain the lanes and place the panel below. A task may be dragged to a day or back to Unscheduled; only scheduled_at changes.
- Dnd-kit DragOverlay renders a full card, and the destination shows a placeholder. Touch uses a dedicated drag handle. The Move menu offers keyboard-accessible day buttons; no date dropdown remains in task cards. Add task stays visible in every day.
- Optimistic schedule projections are app-owned, separate from authoritative snapshots. They preserve revision, deadline and project, and never override a newer server revision. Definite rejection discards the projection and restores the confirmed position. Unknown outcome is labelled and can be reconciled by retrying the same frozen request/key. Pending moves block competing task completion and movement.
- No changes to Core schema, migrations or MCP. Cross-route dragging from an open project page is not implemented; project-filtered Unscheduled is the planning surface.


## UX 2.1 — stage III: unified Inbox and task presentation

- Inbox has one count, one list surface and one empty-state decision. Tasks without project_id and open status share the list with unprocessed captures; archived records are excluded. Existing task sections and subtasks are retained, but the default Tasks heading and separate Captures panel are removed.
- Filtering uses the same normalized literal field matcher for tasks and captures (also Today and task lists). An empty search is not an empty Inbox. Partial Task/Capture results never claim a clear Inbox. Capture remains an independent record kind and its existing conversion workflow is unchanged.
- Shared TaskDate renders compact relative labels, neutral past schedules and distinct deadline/schedule icons with accessible text. Week shows deadline metadata and schedules for Other dates; the day column already conveys the scheduled day. Study uses the same date presentation while its broader layout is reserved for stage IV. No schema or mutation changes.

## UX 2.1 — Area and goal presentation

Area pages use the shared page heading. Edit area is in the page menu. Selecting a goal title opens the goal. The separate disclosure button appears only when there are projects linked to the goal. Empty goal and project groups stay hidden. Create the first goal from the area’s Add record menu. Browse omits goals. Search and existing links still open legacy goals without an area. Projects without a linked goal have their own list. Completed goals remain visible in their area until archived. Goal progress uses stored numeric values (including zero), or completed status when no estimate exists. The area hides progress when it is unknown. The Goals dashboard template uses the existing list-block contract and can be assigned as Overview or combined with other blocks. Study tasks reuse TaskRow, with lazy loading and partial-data states preserved. No schema migration is required.

## UX 2.1 — navigation read budget

The navigation catalog keeps its last confirmed snapshot in memory for up to 30 seconds between route changes, coalesces navigation-triggered reads, and refreshes explicitly on window focus, manual refresh and writes to catalog entities. Failed or superseded reads never replace a newer snapshot. Task-only saves leave unrelated catalog sources alone. Overview reuses identical list sources within a single view load; no task result is reused across separate view generations. These changes reduce request counts; production latency has not been measured. No mutation retries or write caching are introduced.

## UX 2.2 — Visual cohesion

The shell owns the single primary page heading and displays confirmed record titles for detail routes and custom Overview. Parent breadcrumbs use existing record links, not guessed ownership. SpaceHeader is a metadata/action row shared by areas, goals, projects, subjects, collections and dashboards. Lists use smaller count headings; record IDs no longer appear in ordinary collection and table rows. The desktop sidebar can collapse to the existing 72px navigation rail; only this boolean presentation preference is stored locally, and mobile navigation is unchanged. Keyboard focus remains visible; action menus support arrow navigation, Home, End, Escape and focus-out dismissal. Visual changes do not modify record contracts, schema, mutation semantics or server behavior.

## UX 2.2 — Task Interaction

Inline creation uses a literal title and existing route/section/day defaults. Drafts are in memory across route changes; uncertain creates have a single frozen request with explicit retry. The full editor remains available through More options. Existing tasks use the same editor and mutation bridge in a desktop right-hand inspector; mobile keeps its accessible sheet. Successful non-recurring completion offers an eight-second Undo using the existing atomic restore_tree operation and the confirmed root revision. A failed CAS never overwrites newer changes, and uncertain undo retains the same mutation key. Recurring completion is deliberately excluded from Undo because its new occurrence is a separate mutation. Existing completion and Week move semantics remain unchanged.

## UX 2.2 — Planning Workspace

Week keeps seven desktop lanes, with a searchable, optionally grouped Unscheduled pool and selection of visible eligible tasks. Bulk scheduling invokes the existing revision-checked move independently for each task; it is not an atomic multi-record operation. Each task retains its deadline and project, and the original move recovery behavior remains in force. Wide screens support a 220–360px pool; mobile offers Week and Day modes without removing the date picker or move dialog. Calendar already supported independent layer toggles; the new wide layout places the selected-day agenda beside the grid. Today presents a compact count summary. No schema or API changes.

## UX 2.2 — Navigation and Command Center

Ctrl/Cmd+K and Search open a modal palette on the current route. Commands are available immediately. Recent selections store up to eight IDs and kinds in memory. Opening the palette resolves each ID again with `note_stat` for notes or `get` for other records. This respects renames, archives and folder access changes.

Typing requests sources for the selected category. Each open palette shares pending and successful reads across category changes. Retry only reloads failed sources. A change of query or category resets the scroll position. Late results keep a keyboard selection in view. The filter icon switches to the current view where supported.

Filters & Labels combines text, date mode, project, label, status, priority and sort order. The bookmark button opens the save form. Filter definitions, pins and area expansion preferences stay in the local browser. Shared space favorites use record revisions and mutation receipts. Quick capture stores literal text or a link as a Capture record and preserves the request for explicit retry after an unknown outcome.

## UX 2.2 — Adaptive Areas

Area title is display text, not a feature switch. Optional `data.area_view` selects Tasks, Study or Finance; `data.subject_collection_id` identifies an existing subject collection in the area; `data.workspace_page_id` embeds an existing WorkspacePage using the same validated rendering and source queries. These are additive JSON fields with existing typed references and audited CAS updates. The automatic compatibility resolver recognizes existing subject tables by field keys or legacy collection title, and detects finance from scoped records. Empty areas may explicitly select a mode. Ambiguous, incomplete or unavailable subject discovery is surfaced, not silently resolved. Embedded sources retain their original scope, including create actions. Native goals, projects, collections and area tasks remain available. No data migration or automatic conversion occurs on reads. The historical destructive subject-notes cleanup remains deliberately restricted to its original legacy scope.

## UX 2.2 — Dynamic Workspace Builder

The existing WorkspacePage editor now exposes a block library, two-column design canvas, pointer drag and keyboard reorder buttons, a selected-block inspector and a read-only preview using the production dashboard renderer. Width is Half or Full, as required by the existing layout contract. The inspector edits source scope, plan scope, typed filters, sort, table columns and chart/metric settings; advanced JSON retains formulas and other valid configuration. Preview queries use the bounded read-only source loader and do not write records. The canvas sketches are illustrative, not data. Historical layouts can be loaded by revision into the unsaved draft; Save uses the original revision CAS, not an unconditional restore. No new schema, migrations, dependencies, executable blocks or MCP operations. Record data remains limited to 16 KiB and 12 blocks.

## UX 2.3 — Compact Task Design

Shared task rows use a 14px title, 18px completion circle, 11px metadata and a thin divider, with a compact desktop row and the existing larger touch targets. Week uses quiet divider-separated rows; the drag overlay remains a distinct card. Task lists always begin with an unsectioned group, even when empty, with exactly one contextual Add task. Named sections follow in configured order and expose their own Add task when expanded. Incidental list, section, day and study counts and the redundant Today summary are removed; user-requested dashboard metrics, data truncation warnings and active selection/batch results remain. Capture retirement, task composer, optimistic mutations, archives and section drag-and-drop are later UX 2.3 stages. No server or schema changes.

## UX 2.3 — Unified Task Composer

Inline creation and the global task editor reuse TaskEditor, the same fields, and a shared create request builder. Inline titles are literal by default; existing global-editor natural-language suggestions remain supported. Explicit options include planned day, optional clock time, deadline, description, repeat, labels, status, project and section. Inline drafts and frozen uncertain requests are session-memory only. Task-option panels use viewport-constrained native top-layer popovers on supporting desktop browsers and inline panels on mobile/fallback. The additive boolean `scheduled_has_time` distinguishes explicit time from day-only scheduling (legacy missing flag is day-only); date and deadline remain independent. Existing week moves preserve explicit time metadata and clear it on unscheduling. Inbox is Task-only; Capture creation, search and normal navigation UI are retired, no old records are converted or deleted, historical Core kind remains supported. Full calendar timeline and optimistic completion/archiving are subsequent stages.

## UX 2.3 — Instant Interactions

Completion and single-record archive/restore start a short exit immediately. A separate revision-scoped presentation projection hides the records after the motion interval, regardless of network latency. Confirmed receipts alone update authoritative data. Rejections remove the projection; uncertain outcomes restore the last known display, lock overlapping writes, and expose an independent frozen retry per operation. Loaded descendants animate with their parent for completion; Core remains authoritative for the complete tree. Archive is non-cascading, distinct from Completed, and available in More with search and restore; confirmed archive Undo uses the returned revision. Recurring completion still does not offer Undo because it creates another occurrence. Archive and restore use existing Core operations; the additive archived_only filter is available in HTTP and MCP list, without SQL migrations. Week no longer renders Saving on the task; its uncertain-outcome recovery remains visible. Retry and undo journals remain session-memory only.

## UX 2.3 — Lists & Study

Root tasks can be reordered within and across visible sections by pointer drag or menu actions. A move onto a root inserts before it; a move onto the section background/header appends. Integer ranks persist in Task.data.position; existing unranked roots have deterministic ID order. A free rank requires one update; dense or unranked destinations are rebalanced sequentially with revision checks and frozen retry. A partial failure retains confirmed updates and refreshes; no transaction across multiple requests is claimed. Child links and other task properties remain unchanged. Ordering is disabled while filtering, when loaded lists are partial, or when involved tasks have pending operations. Legacy/foreign section membership and orphan/cyclic roots are not silently reassigned. Study supports independent disclosures, a group toggle for two or more subjects, one score/deadline summary per header, and inline teacher/material details without the Open subject action. The existing direct subject route remains valid. Empty area navigation nodes have no expansion affordance; shared disclosures animate with reduced-motion support. Route changes reset view-local text filters, including hash/back navigation. No SQL or MCP schema changes.

## Habits and Today

- Today and Week list tasks scheduled for a specific time on that day in chronological order, followed by untimed work in its existing order. Project and section ordering stays independent.
- Habits and Today share the same reminder order. Habits with no reminder follow timed habits, with title as the tiebreaker.
- The weekly tracker shares a single date axis. On a wide screen each habit occupies one row. On phones the title sits above the same seven controls. Future days use a dashed outline and unscheduled days use a dot. Month keeps the date visible on completed days.
- Tap today to log a single completion. Multiple completions have a separate count and decrement control. The subtitle counts completed days against planned days through today. In the calendar, selecting a day with a multi-count target opens its exact count for editing. Cancel and unchanged values leave the record untouched. Historical entries use the rule effective for that date.
- Today, Habits and Calendar use the shared local clock. Today offers an empty state only when the loaded schedule has no tasks, events or planned habits.

## UX 2.3 — Calendar & final acceptance

Month, Week and Day share the selected local date, independent Events, Deadlines and Scheduled layers, and a selected-day agenda. The separate Week planner keeps Unscheduled in Page options. On phones the add button sits beside the period switch so the agenda stays tappable. In Calendar, Month retains seven columns and defaults to events. Week and Day show scheduled tasks by default. An explicit layer choice persists across mode changes for the mounted calendar.

- Timed tasks combine `scheduled_at`, `scheduled_has_time: true` and optional `estimate_minutes`. An all-day estimate stays in the all-day lane. Deadlines are independent. Hour slots seed local time, and the all-day action seeds a day-only schedule.
- Quick Add and task details offer duration presets, custom minutes and an end clock for timed tasks. The clock resolves to the same day when later than the start and the next day otherwise. The picker shows a changed date and rejects nonexistent local times. A duration whose exact end cannot round-trip through a clock alone remains editable in minutes. Saving only a duration changes only `estimate_minutes`.
- Week and Day use a 24-hour local grid. Each visible day clips events and timed tasks to its own boundaries. Midnight ends are exclusive. Partial mornings start at midnight and full intervening days use the all-day lane. Overlapping blocks share space side by side. Minimum visual sizes affect collision detection only. The exact interval stays available in the agenda and accessible label.
- On phones, Week and Day put layer toggles in one menu. The grid fits above the tab bar. On short screens the weekday heading stays fixed as all-day entries scroll away. A free part of an hour opens Quick Add for that hour, including the bottom edge of the last row.
- A single clock updates the current time marker and task date tones. Changing minutes leaves the viewport in place. Move between hour slots with the arrow keys, Home and End. Enter opens Quick Add. Busy days can expand horizontally without widening the page.
