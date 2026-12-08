# UX 2.4 — Stage I reproducible interaction procedures

Companion to [the acceptance registry](ux24-acceptance.md). IDs, priority, expected outcomes, platform/Core/persistence status and verified evidence remain canonical in that registry. Each row below specifies setup, actions, boundary conditions and the related defect or risk. Procedures include additional manual permutations; this document does not mark them executed. Use an isolated synthetic workspace only. Stage II–V scenario outlines remain in the registry and should receive concrete procedures before their acceptance.

For writes, capture record IDs, relations, revisions and mutation receipts; reload and reread the same records. For cancellation, monitor create/update requests. For read-only interactions, check route, focus, bounds and absence of unintended mutation. Do not equate opening an editor with saving it.

## CREATE

| ID | Preconditions | Actions | Edge cases / scope | Defect or risk |
| --- | --- | --- | --- | --- |
| CREATE-001 | Valid Inbox, Today, Week, Calendar and one detail route per kind | Open global Add record on each loaded route; count dialogs; dismiss by Escape/backdrop. | Unavailable detail: creation disabled rather than inheriting stale context. Route-wide sweep remains broader than tested Inbox/Today. | FAB previously opened Task directly. |
| CREATE-002 | Global menu visible | Choose Task; inspect title field; close without submitting. | Open local task composer first; avoid a second overlay. | Global vs local entry ambiguity. |
| CREATE-003 | Global menu visible | Choose Event; inspect Title, Start, End/date details; cancel. | All-day vs timed event fields; save belongs to Stage III. | No separate confirmed defect. |
| CREATE-004 | Inbox with no selected area or goal | Create uniquely named Project; read Core; locate in Projects without direct URL; reload. | Duplicate title; distinguish by ID; confirm no implicit area. | Mobile global FAB could not create a project. |
| CREATE-005 | Global menu visible | Choose Goal; inspect title and area/details; cancel. | Independent and area-linked Goal; hierarchy tested in CREATE-014/NAV-017. | Standalone Goal navigation missing. |
| CREATE-006 | Global menu visible | Choose Area; inspect title and area mode/details; cancel. | Empty Area and linked workspace; lifecycle belongs to Stage IV. | No separate confirmed defect. |
| CREATE-007 | Global menu visible | Choose Journal entry; inspect body and date; cancel. | Date initialized locally, multiline body; full journal lifecycle Stage IV. | Context inheritance needed for subject note. |
| CREATE-008 | Global menu visible | Choose Expense; inspect amount, currency, date; cancel. | Decimal separators, negative/invalid amount, currency exponent; Stage IV. | No separate confirmed defect. |
| CREATE-009 | Global menu visible | Choose Income; inspect amount, currency, date; cancel. | Same currency/validation contract as Expense; Stage IV. | Income omitted from creation menu. |
| CREATE-010 | Global menu visible | Choose Collection; inspect field definitions; cancel. | Empty or invalid field definitions; Stage IV. | No separate confirmed defect. |
| CREATE-011 | Global menu visible | Choose Page; inspect visual builder and title; cancel. | Empty layout or invalid block; full page lifecycle Stage IV. | No separate confirmed defect. |
| CREATE-012 | Valid route; request monitor attached | For each of ten menu choices, type or select draft data, Cancel; compare route and create requests. | Task draft retained intentionally; generic draft discarded; never count cancel as save. | Guarded overlay dismissal and focus. |
| CREATE-013 | Project section and Study subject exist | Use local Add task (section composer or subject header); save unique title; read task relations. | Subtask and explicit foreign/empty scope; preserve parent relation. | Local/global context could be conflated. |
| CREATE-014 | Area exists and is open | Open global Add record → Goal; inspect selected Area; save; read area_id. | Explicit null/foreign area must not be overwritten; other compatible types separate. | Scope was inferred from stale or implicit selection. |
| CREATE-015 | Project with area relation exists | Open Project; add Task; save; read project_id and area_id. | Project without area; section relation preserved or validated. | Scope inheritance incomplete. |
| CREATE-016 | Goal linked to Area exists | Open Goal; create Project; read goal_id and area_id; open from Goal. | Independent Goal; explicit replacement goal. | Goal hierarchy context incomplete. |
| CREATE-017 | Study area and subject collection row exist | Create task via subject-local action and note via global Journal entry; read subject_id/area_id. | Unsupported kinds must not acquire subject_id; absent subject cannot inherit stale context. | Subject context not consistently preserved. |
| CREATE-018 | Area embeds page with unscoped and foreign-area Task blocks | Add from each block; save; compare Core relations to source; reload. | Explicit null/foreign project or collection; only tested scope as recorded. | Parent page could overwrite source scope. |
| CREATE-019 | Empty Collection with custom field exists | Use New row; enter title and field; save; read collection_id and data; reload. | Same title in another collection; long form tested SHEET-007. | Collection row editor must target exact collection. |
| CREATE-020 | Global Add record visible; request monitor attached | Double click/tap same coordinates quickly; assert one menu and zero writes; dismiss. | Second tap may hit backdrop or new menu option; deliberate keyboard actions allowed. | Rapid repeat could select/dismiss new overlay. |

## MENU

| ID | Preconditions | Actions | Edge cases / scope | Defect or risk |
| --- | --- | --- | --- | --- |
| MENU-001 | Project section and task near lower viewport edge | Scroll row to edge; open action trigger; inspect menu rect; reach final action. | Short screen and long destination list. | Absolute menu clipped by parent scroller. |
| MENU-002 | Section with visible action trigger | Place controlled trigger at four viewport corners; open/close; assert menu rect within viewport; resize. | Smaller visual viewport and offsets; compare geometry unit test. | Missing clamp/flip on viewport edges. |
| MENU-003 | Scroll container and menu trigger | Open within scrolled list; exercise native popover and forced/no-support portal fallback. | Transformed ancestor, overflow clipping, failed showPopover. | Absolute positioning inside scroll container. |
| MENU-004 | Open section/task menu | Tap outside menu without selecting action; check menu gone and no mutation. | Click another trigger; do not activate stale menu. | Outside dismissal needed reliable portal awareness. |
| MENU-005 | Open menu with enabled action | Press Escape; assert menu removed and trigger focused. | Hidden/disconnected trigger must not receive focus. | Focus return missing in edge cases. |
| MENU-006 | Section with disabled actions; task with several enabled actions | ArrowDown/Up, Home/End, Tab; assert focused enabled actions and closure. | One enabled action; multiple enabled; disabled skipped. | Keyboard traversal incomplete. |
| MENU-007 | Project with 18 additional sections | Open task menu, verify scrollHeight > clientHeight; End to Archive, Home to Edit. | Small viewport; last action must be reachable. | Long menu overflow. |
| MENU-008 | Touch context has_touch/is_mobile; no hover | Inspect persistent task/section action triggers and tap one. | Touch-only; no mouse hover or desktop-only hidden controls. | Touch controls inaccessible when hover-dependent. |
| MENU-009 | Expanded section containing task | Open action menu; collapse section without outside pointer event; verify menu closes; reopen section. | Inert/hidden ancestor remains mounted; observer must close menu. | Orphaned portal when disclosure collapses. |
| MENU-010 | Section menu open | Select Rename section; assert correct inline form adjacent to heading; no unrelated editor. | Nested action, outside handler must not swallow selection. | Menu-to-editor handoff could dismiss incorrectly. |
| MENU-011 | Rename form opened from menu | Cancel; assert unchanged title and logical focus restored. | Section collapsed or trigger removed; fallback focus. | Focus return on cancellation. |
| MENU-012 | Touch viewport and open action menu | Resize portrait to landscape and back; menu remains in bounds or closes; verify no orphan. | Trigger leaves viewport; resize observer/visualViewport update. | Stranded overlay during rotation. |

## NAV

| ID | Preconditions | Actions | Edge cases / scope | Defect or risk |
| --- | --- | --- | --- | --- |
| NAV-001 | Loaded Inbox | Use Today and Week navigation; back twice, forward twice; assert routes and view content. | Reload valid route; no stale route selection. | Navigation history and transient overlay cleanup. |
| NAV-002 | Loaded workspace | Open Calendar, Overview, Filters & Labels via desktop sidebar and mobile Browse. | Collapsed rail, no favorites, touch-only. | Navigation availability differences. |
| NAV-003 | Loaded workspace | Open each secondary route through visible navigation; verify expected content and route. | Empty data views still reachable; Telegram settings in More; external providers read-only. | Telegram settings and secondary navigation placement. |
| NAV-004 | New independent Project created through UI | Find exact record in Projects navigation; open without direct URL. | Identical title must be distinguished by ID; fresh catalog retry. | Project creation/discovery inaccessible on mobile. |
| NAV-005 | Independent Project and Area→Goal→Project chain exist | Open both via navigation and linked hierarchy; verify IDs. | Goal-linked project with inherited area relation. | Hierarchy and independent record discovery. |
| NAV-006 | Empty area and area with linked children | Open empty area directly; expand area with children and open it/child. | No fake expansion for leaf area; missing related source. | Empty area could present misleading disclosure. |
| NAV-007 | Goal exists | Pin via header; find favorite; open it; unpin; read Core. | Other favorite kinds covered separately later; local filters distinct. | Mobile favorite control not visible. |
| NAV-008 | Catalog and searchable collection row exist | Search command and record; Enter; close and assert focus; delay collection read, close, release response. | No stale editor after canceled request; retry on definite failure. | Search could not be canceled during read. |
| NAV-009 | Valid detail, archived Goal, missing ID, wrong kind, invalid hash | Open each; reload valid detail; assert unavailable view or fallback; creation disabled for stale scope. | 404 diagnostic only intentionally generated; no stale cached detail. | Detail route accepted wrong kind/missing record. |
| NAV-010 | Calendar with event exists | Use Filter this view; enter nonmatching query then clear; verify event visibility. | Empty results and switching route. | Calendar consumed filter state without exposed control. |
| NAV-011 | Current view has matching and nonmatching items | Set local filter, navigate to another view, check filter does not leak. | Back/forward and per-view saved preferences distinct. | Cross-view query leakage. |
| NAV-012 | Desktop sidebar expanded | Collapse; open area group; reload; expand; verify preference. | Compact rail still has visible labels inside flyout. | Persisted compact rail contract. |
| NAV-013 | Phone viewport with Browse closed | Open Browse; close using outside tap, explicit button and Escape; check focus/inert. | Rotate across breakpoint; no stale Browse panel. | Browse needed closure on route and breakpoint. |
| NAV-014 | Inbox/Today history; Add menu or generic editor open | Navigate back/forward; menu closes; typed editor draft retained; cancel and verify inert cleared. | Original editor scope retained; no accidental save. | Route change could leave transient menus or stale scope. |
| NAV-015 | Fresh page; fail Project catalog reads only | Reload; confirm Area visible and Retry available; restore request; retry. | Warm cache retains last confirmed failed source; total failure separate. | One failed source hid whole catalog. |
| NAV-016 | Touch context at 768×1024 and 1024×768 | Navigate primary and secondary routes; expand Areas; inspect visible text and viewport bounds. | Breakpoints around 760/1000; no horizontal page overflow. | Tablet compact rail hid record labels. |
| NAV-017 | No Area selected | Create independent Goal; find Goals group in sidebar/Browse; reload; archive/recover as tested. | Archived/completed goals should not appear as active links. | Independent goals omitted from navigation. |

## SHEET

| ID | Preconditions | Actions | Edge cases / scope | Defect or risk |
| --- | --- | --- | --- | --- |
| SHEET-001 | Global Add menu open | Open Project; verify title focus; Shift+Tab/Tab cycles; Cancel; verify background restored. | Long generic forms, retry locked form. | Modal focus and background isolation. |
| SHEET-002 | Global Add menu open | Open Task; title receives focus; close via Escape and button; verify draft policy. | Desktop intentionally nonmodal; phone modal. | Focus returned to previous opener instead of Task. |
| SHEET-003 | Global Add trigger visible | Open menu; cycle focus; dismiss; verify focus on logical trigger. | Touch menu and Browse-to-Add transfer. | Focus trap and menu handoff. |
| SHEET-004 | Touch viewport 360×640 | Open Task; expand Description; inspect last field and footer; close. | Shorter 360×400 emulated resize; safe area native separate. | Mobile sheet overflow risk. |
| SHEET-005 | Focused text input in mobile editor | Resize visual viewport; scroll footer into view; check draft and button bounds. | Keyboard offsets and chrome are not reproduced by viewport resize. | Sheet height did not follow visual viewport. |
| SHEET-006 | Physical iOS Safari; authorized isolated synthetic test build | Execute IOS-01…08 in ux24-device-acceptance.md. | Real keyboard, home indicator, browser chrome, portrait/landscape. | Physical-device limitation; not executed. |
| SHEET-007 | Collection with 19 custom fields exists | Open row form; fill first and last fields; reach Create; read persisted values; test Cancel separately. | Required field errors; small screen; preserve fields while scrolling. | Long editor details and custom field labels. |
| SHEET-008 | Event, Journal, Expense and Income editors | Open each; verify relevant required details accessible without hidden field trap; cancel. | Full validation and persistence belong to Stages III/IV. | Required fields not initially discoverable. |
| SHEET-009 | Task/Project title; native IME or synthetic event available | Compose text; press Enter during composition; verify editor remains and zero unintended writes; deliberately save after composition. | Native label/Description composition and Escape require actual OS input. | Premature Enter submission; native IME remains partial. |
| SHEET-010 | Unsaved Task or generic Project draft | Type draft; close; reopen same scope; verify Task retained and Project discarded. | Different scope keys independent; unknown result retry not an ordinary draft. | Draft policy needed explicit regression coverage. |
| SHEET-011 | Modal Add menu or Browse open | Choose Task/Project or Search; close replacement; assert no inert background or leftover scroll lock. | Rotation across mobile breakpoint, focus transfer. | Modal-to-modal cleanup/focus race. |
| SHEET-012 | Generic Project or Task editor with draft and options | Rotate portrait → landscape → portrait; verify text/focus retained; close. | Native keyboard rotation separate; no orphan popover. | Rotation previously restarted focus lifetime. |
