# UX 2.4 — functional acceptance registry

Baseline: UX 2.3 commit `9dd33aa24af15429ba2ebf96aad1c2d30fb4ce5b`. This is a living use-case inventory, not a claim that existing behavior passes. Preserve visual design and data contracts unless an observed defect requires a focused change. All mutation tests use synthetic fixture data, not the owner's workspace.

**Inventory: 278 scenarios across five stages.**

Reproduction procedures: [Stage I (61 cases)](ux24-stage1-procedures.md), [Stages II–V (217 cases)](ux24-stage2-5-procedures.md), [physical-device acceptance](ux24-device-acceptance.md). The procedures supply setup, actions and boundary/defect risks; the status and evidence in this registry remain canonical. Unexecuted manual permutations are not accepted.

## Stage I — verified evidence

Tested code: [e54e0ac](https://github.com/NordCoder/gpt-driven-lifeos/commit/e54e0ac71171fcb24e50da7897b146928d8d4a9a). [CI 48059763599](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48059763599): quality + runtime success, 251/251 unit/integration tests, Worker/D1 acceptance, 23 tools unchanged, production bundle, Telegram UI, desktop and touch-emulated LifeOS Chromium. [Browser diagnostics](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48059763599/artifacts/16166547540) include real menu/rename screenshots on both devices.

- CREATE-001..012: all ten editor options reachable, cancel sends no create and preserves route; required Event/Journal/Expense/Income/Collection fields visible. Tested project creation and navigation discovery separately (CREATE-004, NAV-004). Other entity writes remain assigned to stages II–IV.
- SEC-001..003: project-scoped section creation through UI, create linked task, rename adjacent to heading, exact same task record after rename, reload, cancel leaves title unchanged. Global/area/subject section lifecycle and ordering still have their own acceptance cases.
- MENU-001/003/004/005/008/010: geometry within viewport, desktop native popover and touch portal fallback, touch without hover, action-to-editor, outside dismissal and Escape. Full edge/rotation/keyboard navigation matrix remains pending.
- SAVE-002: touch fixture update actually committed to Core, response replaced with invalid envelope, second request used identical arguments and mutation key; revision advanced only once. This does not cover reload while a write is uncertain.
- NAV-010: calendar filter hides nonmatching event on desktop and touch. Unit tests cover compatible context defaults and explicit scope precedence.

Scope limits: desktop/mobile tested through Chromium; native iOS Safari, OS software keyboard, tablet orientation and remaining individual rows have not been accepted. Section create/rename retry is held in the mounted list, not durable across reload/navigation. Stage I implementation and focused regression acceptance pass, but the registry is not globally complete. No production deployment.

Independent Goal navigation: [be49b78](https://github.com/NordCoder/gpt-driven-lifeos/commit/be49b78447c0698254d670908a1326b5ae8604ae), [CI 48062538767](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48062538767), 252/252 tests, NAV-017 desktop and touch passed.

Navigation and mobile dialog acceptance: [4a1f2e3](https://github.com/NordCoder/gpt-driven-lifeos/commit/4a1f2e3be70b485aae1afcf783f734a984f6dc49), [CI 48064224447](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48064224447): 255/255 tests, quality/runtime/build and both Chromium suites passed. NAV-001/002/003/007/009/017, SHEET-003 verified on desktop and touch. NAV-013 verified touch including breakpoint resize; SHEET-012 generic editor retained draft and focus through emulated rotation. Direct detail routes now reject unavailable records and stale creation scope; confirmed unavailability clears cached detail. The prior CI 48063662851 exercised the route tests successfully but failed the final console assertion on two intentionally triggered HTTP 404 responses; the corrected test explicitly verifies the expected 404 and removes only its diagnostic. Native iOS/WebKit, actual keyboard and remaining editor types/orientation scenarios are not accepted.

Editor and keyboard acceptance: [99f3d61](https://github.com/NordCoder/gpt-driven-lifeos/commit/99f3d6125c125d04a4fb7dc79db89eb99d39558c), [CI 48066381214](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48066381214), 255/255 tests and both Chromium suites passed. Confirmed generic frozen retry, history with editor/menu, section cancel focus, keyboard navigation (single enabled action), local filter isolation, emulated rotation with both editor types. Synthetic IME on Project is partial; native IME and WebKit remain unverified.

Linked creation and context menu acceptance: [2bae7e4](https://github.com/NordCoder/gpt-driven-lifeos/commit/2bae7e4faf41a26a52f188cfa565788ef551551c), [CI 48071835123](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48071835123): 258/258 tests; quality, runtime and both Chromium suites passed. Confirmed CREATE-013/014/015/016/017/019, NAV-005/006, MENU-006/007/009/012, keyboard and disclosure behavior with 18 additional project sections. Baseline also verifies desktop compact rail persistence and a 360x640 mouse-emulated task editor. Previous run stopped on an ambiguous subject New task selector; exact header-action selector resolved it. Physical device and full keyboard/viewport coverage remain open.

Catalog/creation and editor acceptance: [fa7743a](https://github.com/NordCoder/gpt-driven-lifeos/commit/fa7743a3ecb7625570072b071a21ec3c8ce2b59c), [CI 48074044654](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48074044654): 260/260 tests, quality, runtime and both Chromium suites passed. Confirmed CREATE-020, NAV-015, SHEET-002/004/005/010 and synthetic IME (SHEET-009 partial). Prior desktop focus regression resolved. Touch viewport resize is not a real iOS software keyboard test.

Final Chromium acceptance: [53c3f99](https://github.com/NordCoder/gpt-driven-lifeos/commit/53c3f9951452fc8350b1ea214e32430f6c6b6721), [CI 48075376360](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48075376360): 262/262 tests and all quality/runtime/browser jobs passed. Confirmed MENU-002 four controlled viewport corners and visual-viewport unit geometry, CREATE-018 embedded dashboard unscoped/foreign area and persisted Core values, SHEET-007 a 19-field collection form, NAV-016 tablet 768×1024 and 1024×768 touch navigation. The previous dashboard test failed because navigating to the same hash did not refresh the external Core change; explicit reload plus persisted reference assertion resolved it.

Stage I registry: desktop 52 Pass / 53 applicable, 1 Partial (synthetic IME); touch 58 Pass / 60 applicable, 1 Partial (synthetic IME), 1 Pending (physical iOS keyboard/safe areas). These are row-level counts, including scoped passes, not claims of exhaustive end-to-end coverage of every entity or device. A focused WebKit iPhone-emulated suite is added to CI; see the final gate below. Native iOS keyboard, browser chrome, safe-area behavior and native IME still require physical-device acceptance. No production deployment.

First WebKit run: [8d9bcf2](https://github.com/NordCoder/gpt-driven-lifeos/commit/8d9bcf23bba930686e7b3d37e8bfe4bbe3e5a88c), [CI 48076034991](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48076034991). All functional WebKit markers passed (project creation/discovery, section rename and task membership, emulated sheet resize/draft), but final console assertion failed on three CSP style diagnostics and the unsupported Chromium-specific interactive-widget viewport argument. CSP is unchanged. The next candidate restores mobile geometry using individual CSSOM properties and logs securitypolicyviolation events; only the exact unsupported viewport warning is classified as informational. Full WebKit acceptance is pending. See [physical-device acceptance](ux24-device-acceptance.md) for the outstanding native tests.

Second WebKit run: [aa4c25d](https://github.com/NordCoder/gpt-driven-lifeos/commit/aa4c25db114de6c7798daf523dd2d779e97f4cec), [CI 48076977692](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48076977692). Chromium and 262/262 unit/integration tests passed; all WebKit functional markers passed, but the three CSP console diagnostics persisted. The CSSOM change was not sufficient to explain them. Inspection of the exact pinned Playwright 1.56.0 [screenshotter](https://github.com/microsoft/playwright/blob/v1.56.0/packages/playwright-core/src/server/screenshotter.ts) and [WebKit implementation](https://github.com/microsoft/playwright/blob/v1.56.0/packages/playwright-core/src/server/webkit/wkPage.ts) confirmed that screenshot preparation unconditionally injects a temporary inline style in WebKit. The next run removes screenshots from the functional acceptance path and uses a separate script-free page with the identical strict CSP as a diagnostic control. No actual application CSP error is suppressed. The control and repeat acceptance results are pending.

### Stage I final automated gate

Verified code candidate: [5522834](https://github.com/NordCoder/gpt-driven-lifeos/commit/5522834e81b07cc1ec12770800c2a894b2e1e54f), [CI 48078150832](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48078150832), completed successfully. 262/262 Node tests, quality checks, production build, Worker/runtime and Chromium desktop/touch suites passed. The focused WebKit suite using the Playwright iPhone 13 profile passed project creation/discovery, section creation and rename with retained task membership after reload, Task editor focus, emulated resize and draft recovery. Application console and strict CSP assertion passed without screenshot instrumentation. A script-free control page with the identical CSP reproduced the exact inline-style console diagnostic when Playwright took a screenshot. The unsupported interactive-widget viewport argument is informational only on WebKit; actual CSS and application console errors remain failures. No unsafe-inline was added. [CI diagnostic artifact](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48078150832/artifacts/16175891521).

| Stage I platform | Pass | Fail | Partial | Pending | Not applicable |
| --- | ---: | ---: | ---: | ---: | ---: |
| Desktop | 52 | 0 | 1 | 0 | 8 |
| Touch | 58 | 0 | 1 | 1 | 1 |

**Status: automated Stage I gate passed within the recorded scope; physical acceptance remains blocked.** SHEET-006 (P0) requires actual iOS software keyboard, safe areas and browser chrome; SHEET-009 (P1) remains partial because native IME is unavailable. WebKit is a focused subset, not a second exhaustive 61-case suite. Route-wide global-add permutations, complete per-entity lifecycle and exact full-size desktop/mobile sweeps are not implied by scoped passes. EDGE-007/009/010 and the relevant later-stage rows retain the broader acceptance obligations. Existing project/section smoke tests do not imply acceptance of every scope or section lifecycle. See the [physical-device procedure](ux24-device-acceptance.md).

All 278 scenario IDs now have companion reproduction procedures; future-stage procedures describe planned checks and risks, not implemented fixes. Relative to baseline 9dd33aa, candidate 5522834 is 26 commits ahead, with no schema, migration or MCP contract modifications. The documentation-only closure commit references this tested code candidate. Production deployment, D1 changes and merge to main remain unauthorized. Stage II is not started: task editing, section lifecycle/order, subtasks and filters are next after owner direction.

## Evidence and gate

Every case has an ID, stage, priority, expected result and independent desktop/touch/Core/persistence status. **Pass** means the stated scope was verified in the linked run. **Partial** means only the named part was verified. **Added** means a new automated scenario exists but is not yet accepted. **Pending** means not yet accepted. U = unit/model test added; D = desktop browser; T = touch-emulated Chromium; C = actual fixture Core read/receipt; P = reload/persistence. Existing UX 2.3 smoke is a regression baseline, not evidence for untested UX 2.4 cases. P0 = core accessibility/data integrity; P1 = normal functional workflow; P2 = optional or design decision. A passing run records commit, run id, scenario evidence and remaining limitations. Actual iOS keyboard/Safari acceptance is separate from emulation. Read-only provider operations must not become arbitrary editable records. Every visible mutation requires confirmed persistence or explicit uncertainty, not merely a click or screenshot.

Stage I new evidence: `scripts/lifeos-browser-smoke.py` (UX24 markers; touch context uses `has_touch=True, is_mobile=True`, taps, and same-origin Core verification), `lifeos/ui-intent.test.mjs`, `lifeos/navigation.test.mjs`. For the global menu cases, selecting and canceling an editor is **reachability only** except Project, which is created and reread. End-to-end save coverage for other types belongs to stages II–IV. Native iOS keyboard remains unexecuted; focused WebKit emulation has passed as recorded below. Unit/model coverage U passed in the linked run; it does not establish UI acceptance.

Known baseline findings: bottom + was wired directly to Task, section rename form was at end of list, ActionMenu was positioned absolutely inside scroll containers, Income missing from AddMenu, Calendar consumes query but lacked filter entry, collection edit action and section archive action absent. Collection/schema lifecycle and archive/ordering semantics are deferred to their respective stages.

## Stage I · CREATE

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CREATE-001 | P0 | Open global + from any route; one universal menu | Pass (Inbox/Today) | Pass (Inbox/Today) | Pending | Pending | D,T |
| CREATE-002 | P1 | Choose Task; same compact composer, no second dialog | Pass (open/cancel) | Pass (open/cancel) | Pending | Pending | D,T |
| CREATE-003 | P1 | Choose Event; accessible editor and required fields | Pass (editor) | Pass (editor) | Pending | Pending | D,T |
| CREATE-004 | P0 | Create independent Project; discover it in navigation and reload | Pass | Pass | Pass | Pass | D,T,C,P |
| CREATE-005 | P1 | Choose Goal; accessible editor | Pass (editor) | Pass (editor) | Pending | Pending | D,T |
| CREATE-006 | P1 | Choose Area; accessible editor | Pass (editor) | Pass (editor) | Pending | Pending | D,T |
| CREATE-007 | P1 | Choose Journal entry; body and date accessible | Pass (fields) | Pass (fields) | Pending | Pending | D,T |
| CREATE-008 | P1 | Choose Expense; amount, currency and date accessible | Pass (fields) | Pass (fields) | Pending | Pending | D,T |
| CREATE-009 | P1 | Choose Income; amount, currency and date accessible | Pass (fields) | Pass (fields) | Pending | Pending | D,T |
| CREATE-010 | P1 | Choose Collection; field definitions accessible | Pass (fields) | Pass (fields) | Pending | Pending | D,T |
| CREATE-011 | P1 | Choose Page; builder accessible | Pass (editor) | Pass (editor) | Pending | Pending | D,T |
| CREATE-012 | P1 | Cancel each editor; no write, original route restored | Pass | Pass | Pass (no create requests) | Pending | D,T |
| CREATE-013 | P1 | Local Add task bypasses universal menu and retains scope | Pass (project section and subject) | Pass (project section and subject) | Pass | Pass | browser smoke UX24 CREATE-013 |
| CREATE-014 | P1 | Create from Area; compatible area_id inherited | Pass (Goal) | Pass (Goal) | Pass (Goal) | Pass (linked hierarchy) | browser smoke UX24 CREATE-014 |
| CREATE-015 | P1 | Create task from Project; project_id and area context inherited | Pass (linked area) | Pass (linked area) | Pass | Pass | browser smoke UX24 CREATE-015 |
| CREATE-016 | P1 | Create project from Goal; valid goal_id and area_id | Pass | Pass | Pass | Pass (linked hierarchy) | browser smoke UX24 CREATE-016 |
| CREATE-017 | P1 | Create task/note from Subject; valid subject_id only on supported kinds | Pass (task/note) | Pass (task/note) | Pass (task/note) | Pass | browser smoke UX24 CREATE-017 |
| CREATE-018 | P1 | Explicit null or foreign dashboard source scope not overwritten | Pass (embedded, unscoped/foreign area) | Pass (embedded, unscoped/foreign area) | Pass | Pass | CI 48075376360 |
| CREATE-019 | P1 | Create from empty collection; row targets its collection | Pass | Pass | Pass | Pass | browser smoke UX24 CREATE-019 |
| CREATE-020 | P1 | Double-tap global +; one overlay and one creation intent | Pass | Pass | Pass (no accidental writes) | N/A | CI 48074044654 |

## Stage I · MENU

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| MENU-001 | P0 | Open section/task menu at lower viewport edge; all actions reachable | Pass | Pass | N/A | N/A | D,T |
| MENU-002 | P1 | Open menu at top/left/right edges and resize; clamp without horizontal overflow | Pass (controlled anchors) | Pass (controlled anchors) | Unit | N/A | CI 48075376360; popover-placement.test.mjs |
| MENU-003 | P1 | Use menu inside scroller with native top layer and portal fallback | Pass (native) | Pass (fallback) | N/A | N/A | D,T |
| MENU-004 | P1 | Tap outside menu; close without action | Pass | Pass | N/A | N/A | D,T |
| MENU-005 | P1 | Escape closes menu; focus returns to trigger | Pass | Pass | N/A | N/A | D,T |
| MENU-006 | P1 | Keyboard ArrowUp/Down/Home/End and Tab; disabled actions skipped | Pass | Pass | N/A | N/A | browser smoke UX24 MENU-006 |
| MENU-007 | P1 | Long menu scrolls; final action reachable | Pass | Pass | N/A | N/A | browser smoke UX24 MENU-007 |
| MENU-008 | P0 | Touch without hover; persistent discoverable trigger | N/A (touch-specific) | Pass (no hover) | N/A | N/A | T |
| MENU-009 | P1 | Menu in expanded/collapsed disclosure; no clipping or ghost target | Pass | Pass | N/A | N/A | browser smoke UX24 MENU-009 |
| MENU-010 | P1 | Choose menu action and open correct editor without accidental dismissal | Pass | Pass | N/A | N/A | D,T |
| MENU-011 | P1 | Cancel editor from menu; focus returns sensibly | Pass (section) | Pass (section) | N/A | N/A | browser smoke UX24 MENU-011 |
| MENU-012 | P1 | Rotate tablet/phone with menu open; no stranded overlay | N/A | Pass (emulated resize) | N/A | N/A | browser smoke UX24 MENU-012 |

## Stage I · NAV

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| NAV-001 | P1 | Primary navigation Inbox/Today/Week and back/forward | Pass | Pass | N/A | N/A | browser smoke UX24 NAV-001 |
| NAV-002 | P1 | Reach Calendar, Overview, Filters via sidebar/Browse | Pass | Pass | N/A | N/A | browser smoke UX24 NAV-002 |
| NAV-003 | P1 | Reach Archive, Completed, Activity, Journal, Finance, Collections, Pages, Integrations, Automations | Pass | Pass | N/A | N/A | browser smoke UX24 NAV-003 |
| NAV-004 | P1 | Discover newly created project via sidebar/Browse without direct URL | Pass | Pass | Pass | Pending | D,T,C |
| NAV-005 | P1 | Open independent and area/goal-linked projects | Pass | Pass | Pass | Pass (linked hierarchy) | browser smoke UX24 NAV-005 |
| NAV-006 | P1 | Open area with and without children; no fake expansion | Pass | Pass | N/A | N/A | browser smoke UX24 NAV-006 |
| NAV-007 | P1 | Pin/unpin favorite and open it from both navigation surfaces | Pass (Goal) | Pass (Goal) | Pass (Goal) | Pending | browser smoke UX24 NAV-007 |
| NAV-008 | P1 | Search records and commands; close and restore focus | Pass | Pass | N/A | N/A | CI 48072693747 |
| NAV-009 | P1 | Reload direct valid link; invalid route fallback; missing/archived record recovery | Pass (tested routes) | Pass (tested routes) | Pass (archived Goal, missing/wrong kind) | Pass (Goal reload) | view-queries.test.mjs, browser smoke UX24 NAV-009 |
| NAV-010 | P1 | Calendar view filter actually available and changes results | Pass | Pass | N/A | N/A | D,T,U |
| NAV-011 | P1 | Navigate while local filter set; no filter leaks to next view | Pass | Pass | N/A | N/A | browser smoke UX24 NAV-011 |
| NAV-012 | P1 | Compact rail expands and persists preference | Pass | N/A (phone) | N/A | Pass (local preference) | baseline browser smoke (CI 48071835123) |
| NAV-013 | P1 | Mobile Browse open/close via backdrop, button and Escape | N/A | Pass | N/A | N/A | browser smoke UX24 NAV-013 |
| NAV-014 | P1 | Back/forward while editor or dialog open; no inaccessible background | Pass (generic editor and Add menu) | Pass (generic editor and Add menu) | N/A | N/A | browser smoke UX24 NAV-014 |
| NAV-015 | P1 | Catalog partial/error retains usable navigation and retry | Pass (cold failure/retry) | Pass (cold failure/retry) | Pass (unit/fixtures) | N/A | CI 48074044654 |
| NAV-016 | P1 | Tablet portrait/landscape exposes every navigation item | N/A (tablet touch) | Pass (768/1024) | N/A | N/A | CI 48075376360 |
| NAV-017 | P1 | Create independent Goal; discover it in ordinary navigation; reopen after reload | Pass | Pass | Pass | Pass | `workspace-navigation.test.mjs`, browser smoke UX24 NAV-017 |

## Stage I · SHEET

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SHEET-001 | P1 | Open and dismiss generic editor with focus trap | Pass (Project) | Pass (Project) | N/A | N/A | browser smoke UX24 SHEET-001 |
| SHEET-002 | P1 | Open and dismiss task editor; keyboard and pointer | Pass | Pass | N/A | N/A | CI 48074044654 |
| SHEET-003 | P1 | Open and dismiss global creation menu; focus trap and return | Pass | Pass | N/A | N/A | browser smoke UX24 SHEET-003 |
| SHEET-004 | P1 | Mobile sheet fits short 360×640 viewport | N/A | Pass (360x640 touch) | N/A | N/A | CI 48074044654 |
| SHEET-005 | P1 | Resize visual viewport while text input focused; footer remains reachable | N/A | Pass (emulated resize, not OS keyboard) | N/A | N/A | CI 48074044654 |
| SHEET-006 | P0 | Actual iOS software keyboard, safe areas and browser chrome | N/A | Pending (physical iOS) | N/A | N/A | physical device unavailable |
| SHEET-007 | P1 | Scroll long form to required fields and Save/Cancel | Pass (19-field collection) | Pass (19-field collection) | Pass | Pass | CI 48075376360 |
| SHEET-008 | P1 | Required details visible for Event, Journal and money forms | Pass | Pass | N/A | N/A | D,T |
| SHEET-009 | P1 | IME composition and Enter do not submit prematurely | Partial (synthetic IME, Project/Task) | Partial (synthetic IME, Project/Task) | Pending | N/A | CI 48074044654; native IME unverified |
| SHEET-010 | P1 | Close/cancel unsaved editor; predictable draft policy | Pass (task retained, generic discarded) | Pass (task retained, generic discarded) | N/A | N/A | CI 48074044654 |
| SHEET-011 | P1 | Modal-to-modal handoff; no leftover inert background or scroll lock | Pass (inert) | Pass (inert/scroll lock) | N/A | N/A | D,T |
| SHEET-012 | P1 | Rotate screen while editor open; no loss of typed values | N/A | Pass (generic and task, emulated resize) | N/A | N/A | browser smoke UX24 SHEET-012 |

## Stage II — implementation decisions

Task scope fields follow the existing independent Core relations: selecting another project does not implicitly discard an area or subject; selecting Inbox explicitly clears only project_id. The editor exposes all three choices, lists sections compatible with the actual draft relations, retains a compatible section, and clears an incompatible or unknown section on explicit scope changes. Subject selection loads a chosen study collection on demand and discloses partial/error reads. Existing historical references are not silently rewritten on unrelated edits. Parent/descendant movement policy is still assigned to SUB-011.

Stage II recurrence date policy: the deadline anchors a repeat when present, otherwise the planned day. Move existing deadline and planned day forward by the same calendar-day displacement, preserving their relative offset and local scheduled time. Scheduled-only repeats no longer gain an artificial deadline. Undated repeats receive a next deadline as before. Unit tests added; recurrence receipt/retry and end-to-end date acceptance remain pending.

## Stage II · TASK

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TASK-001 | P1 | Create from Inbox, Today, Week, Calendar, project, area, subject and dashboard; validate intended context | Added | Added | Added | Added | New browser candidate: creation matrix across eight sources; not yet executed |
| TASK-002 | P1 | Edit title | Pass | Pass | Pass | Pass | browser smoke UX24 TASK-002/003/004/005/006/010; b13f099 CI 48093396710 |
| TASK-003 | P1 | Edit multiline description | Pass | Pass | Pass | Pass | browser smoke UX24 TASK-002/003/004/005/006/010; b13f099 CI 48093396710 |
| TASK-004 | P1 | Set custom status | Pass | Pass | Pass | Pass | browser smoke UX24 TASK-002/003/004/005/006/010; b13f099 CI 48093396710 |
| TASK-005 | P1 | Set and clear priority | Pass | Pass | Pass | Pass | browser smoke UX24 TASK-002/003/004/005/006/010; b13f099 CI 48093396710 |
| TASK-006 | P1 | Add/remove/deduplicate labels | Pass | Pass | Pass | Pass | browser smoke UX24 TASK-002/003/004/005/006/010; b13f099 CI 48093396710 |
| TASK-007 | P1 | Set/clear deadline independently of planned date | Pass | Pass | Pass | Pass | browser smoke UX24 TASK-007/008; b13f099 CI 48093396710 |
| TASK-008 | P1 | Set/clear scheduled day and explicit clock time | Pass | Pass | Pass | Pass | browser smoke UX24 TASK-007/008; b13f099 CI 48093396710 |
| TASK-009 | P1 | Set supported recurrence; next occurrence exactly once | Pass | Pass | Pass | Pass | repeat-dates.test.mjs; UX24 TASK-009/023; b13f099 CI 48093396710 |
| TASK-010 | P1 | Reject unsupported recurrence with actionable message | Pass | Pass | Pass | Pass | browser smoke UX24 TASK-002/003/004/005/006/010; b13f099 CI 48093396710 |
| TASK-011 | P1 | Move between projects | Pass | Pass | Pass | Pass | task-scope.test.mjs; task-editor-dom.test.mjs; UX24 TASK-011/012/013/014/015; b13f099 CI 48093396710 |
| TASK-012 | P1 | Move project task to Inbox | Pass | Pass | Pass | Pass | task-scope.test.mjs; task-editor-dom.test.mjs; UX24 TASK-011/012/013/014/015; b13f099 CI 48093396710 |
| TASK-013 | P1 | Move task between areas | Pass | Pass | Pass | Pass | task-scope.test.mjs; task-editor-dom.test.mjs; UX24 TASK-011/012/013/014/015; b13f099 CI 48093396710 |
| TASK-014 | P1 | Move task between subjects | Pass | Pass | Pass | Pass | task-scope.test.mjs; task-editor-dom.test.mjs; UX24 TASK-011/012/013/014/015; b13f099 CI 48093396710 |
| TASK-015 | P1 | Preserve or clear incompatible section when owner changes | Pass | Pass | Pass | Pass | task-scope.test.mjs; task-editor-dom.test.mjs; UX24 TASK-011/012/013/014/015; b13f099 CI 48093396710 |
| TASK-016 | P1 | Open and edit from every task display | Added | Added | Added | Added | New browser candidate: same task edited from seven displays; not yet executed |
| TASK-017 | P1 | Complete task; immediate visual exit, confirmed notification | Added | Added | Added | Added | New browser candidate: delayed completion receipt and immediate exit; not yet executed |
| TASK-018 | P1 | Reopen completed task | Added | Added | Added (as applicable) | Added | browser smoke UX24 TASK-018; full CI pending |
| TASK-019 | P1 | Archive from row, inspector and Week | Added (Week) | Added (Week) | Added | Added | UX24 TASK-019/020; previous desktop row and inspector smoke |
| TASK-020 | P1 | Restore from archive; original context retained | Added (Week) | Added (Week) | Added | Added | UX24 TASK-019/020; previous desktop row and inspector smoke |
| TASK-021 | P1 | Undo completion; conflict-safe | Added | Added | Added (as applicable) | Added | browser smoke UX24 TASK-021; full CI pending |
| TASK-022 | P1 | Undo archive; conflict-safe | Added | Added | Added (as applicable) | Added | browser smoke UX24 TASK-022; full CI pending |
| TASK-023 | P1 | Complete repeating task with confirmed next occurrence and safe failure recovery | Pass | Pass | Pass | Pass | repeat-dates.test.mjs; UX24 TASK-009/023; b13f099 CI 48093396710 |
| TASK-024 | P1 | Edit canceled task status and verify visibility | Added | Added | Added (as applicable) | Added | browser smoke UX24 TASK-024; saved-filters.test.mjs / section-batch.test.mjs as applicable; CI 104 stopped before status change on a stale same-route fixture snapshot; explicit reload added. |
| TASK-025 | P1 | Create from empty view and filtered view; no silent disappearance | Added | Added | Added (as applicable) | Added | browser smoke UX24 TASK-025; saved-filters.test.mjs / section-batch.test.mjs as applicable |
| TASK-026 | P1 | Handle duplicate task names by id | Pass (edit by ID) | Added | Added (as applicable) | Added | browser smoke UX24 TASK-026; saved-filters.test.mjs / section-batch.test.mjs as applicable; CI 48138845920 desktop marker passed (overall failure) |
| TASK-027 | P1 | Long title, Unicode, rich text escaping | Pass (literal round trip) | Added | Added (as applicable) | Added | browser smoke UX24 TASK-027; saved-filters.test.mjs / section-batch.test.mjs as applicable; CI 48138845920 desktop marker passed (overall failure) |
| TASK-028 | P1 | Create task with no date/project/label/status override | Added | Added | Added (as applicable) | Added | browser smoke UX24 TASK-028; saved-filters.test.mjs / section-batch.test.mjs as applicable |
| TASK-029 | P1 | Simultaneously edit two tasks and retain independent drafts | Pass | Added | Added (as applicable) | Added | browser smoke UX24 TASK-029; saved-filters.test.mjs / section-batch.test.mjs as applicable; CI 48138845920 desktop marker passed (overall failure) |

## Stage II · SEC

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SEC-001 | P1 | Create section within project or global scope; persisted scope_id | Pass (project/global) | Pass (project) | Pass (project) | Pending | D,T,C; global scope candidate added; CI 48138845920 desktop marker passed (overall failure) |
| SEC-002 | P0 | Rename section adjacent to header; preserve task membership and id after reload | Pass | Pass | Pass | Pass | D,T,C,P |
| SEC-003 | P1 | Cancel rename; unchanged section and task records | Pass | Pass | Pass (title unchanged) | Pending | D,T,C |
| SEC-004 | P1 | Rename collapsed section without expanding it | Pass | Added | Added (as applicable) | Added | browser smoke UX24 SEC-004; saved-filters.test.mjs / section-batch.test.mjs as applicable; desktop marker in CI 48118368032 (overall run failed); CI 48138845920 desktop marker passed (overall failure) |
| SEC-005 | P1 | Create and rename area/subject section where supported | Pass | Added | Added (as applicable) | Added | browser smoke UX24 SEC-005; saved-filters.test.mjs / section-batch.test.mjs as applicable; desktop marker in CI 48118368032 (overall run failed); CI 48138845920 desktop marker passed (overall failure) |
| SEC-006 | P1 | Reorder sections with equal or missing positions | Pass | Added | Added (as applicable) | Added | browser smoke UX24 SEC-006; saved-filters.test.mjs / section-batch.test.mjs as applicable; desktop marker in CI 48118368032 (overall run failed); CI 48138845920 desktop marker passed (overall failure) |
| SEC-007 | P1 | Move root task before/after another within section | Pass | Added | Added (as applicable) | Added | browser smoke UX24 SEC-007; saved-filters.test.mjs / section-batch.test.mjs as applicable; desktop marker in CI 48118368032 (overall run failed); CI 48138845920 desktop marker passed (overall failure) |
| SEC-008 | P1 | Move root between named sections | Pass | Added | Added (as applicable) | Added | browser smoke UX24 SEC-008; saved-filters.test.mjs / section-batch.test.mjs as applicable; desktop marker in CI 48118368032 (overall run failed); CI 48138845920 desktop marker passed (overall failure) |
| SEC-009 | P1 | Move root into/out of unsectioned group | Pass | Added | Added (as applicable) | Added | browser smoke UX24 SEC-009; saved-filters.test.mjs / section-batch.test.mjs as applicable; desktop marker in CI 48118368032 (overall run failed); CI 48138845920 desktop marker passed (overall failure) |
| SEC-010 | P1 | Move with touch drag and accessible menu alternative | Pass (mouse/menu) | Added | Added | Added | New browser candidate: touch CDP and mouse drag plus menu movement; not yet executed; CI 48138845920 desktop marker passed (overall failure) |
| SEC-011 | P1 | Move parent with children; preserve links | Pass (tree move) | Pass (tree move) | Pass | Pass | move-task-tree.mjs; core.test.mjs; b13f099 CI 48093396710; desktop drag, editor touch |
| SEC-012 | P1 | Archive empty section; restore if supported | Pass | Pass | Pass | Pass | core.test.mjs; UX24 SEC-012/013/018; b13f099 CI 48093396710 |
| SEC-013 | P1 | Archive nonempty section with explicit preservation strategy; no hidden task loss | Pass | Pass | Pass | Pass | core.test.mjs; UX24 SEC-012/013/018; b13f099 CI 48093396710 |
| SEC-014 | P1 | Legacy section conversion; partial and duplicate-name handling | Pass (conversion/retry) | Added | Added (as applicable) | Added | browser smoke UX24 SEC-014; saved-filters.test.mjs / section-batch.test.mjs as applicable; desktop marker in CI 48118368032 (overall run failed); CI 48138845920 desktop marker passed (overall failure) |
| SEC-015 | P1 | Filtered/partial list disables unsafe ordering with explanation | Pass (filter/sort guard) | Added | Added (as applicable) | Added | browser smoke UX24 SEC-015; full CI pending; desktop marker in CI 48118368032 (overall run failed); alternate visual sort locks rank writes; candidate added; CI 48138845920 desktop marker passed (overall failure) |
| SEC-016 | P1 | Move into empty or collapsed destination | Pass | Added | Added (as applicable) | Added | browser smoke UX24 SEC-016; saved-filters.test.mjs / section-batch.test.mjs as applicable; desktop marker in CI 48118368032 (overall run failed); CI 48138845920 desktop marker passed (overall failure) |
| SEC-017 | P1 | Rebalance dense ranks; report partial failure and preserve receipts | Pass (section batch replay) | Added | Added (as applicable) | Added | section-batch.test.mjs; task order existing journal + explicit counts; dedicated UI mid-rebalance fault pending; new second-write lost-receipt/retry browser candidate; CI 48138845920 desktop marker passed (overall failure) |
| SEC-018 | P1 | Handle archived/missing section references safely | Pass (archived reference) | Pass (archived reference) | Pass (archived); missing-link unit added | Pass (archived reference) | core.test.mjs; UX24 SEC-012/013/018; b13f099 CI 48093396710; missing-reference import still pending; new simulated imported-cycle/missing-link read browser candidate, not a D1 migration test |

## Stage II · SUB

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SUB-001 | P1 | Add child to existing parent | Pass | Pass | Pass | Pass | core.test.mjs; task-tree.test.mjs; UX24 SUB-001..008; f62a293 CI 48096165716 |
| SUB-002 | P1 | Add nested child | Pass | Pass | Pass | Pass | core.test.mjs; task-tree.test.mjs; UX24 SUB-001..008; f62a293 CI 48096165716 |
| SUB-003 | P1 | Fold/unfold children; correct keyboard/touch controls | Pass | Pass | Pass | Pass | core.test.mjs; task-tree.test.mjs; UX24 SUB-001..008; f62a293 CI 48096165716 |
| SUB-004 | P1 | Edit child independently | Pass | Pass | Pass | Pass | core.test.mjs; task-tree.test.mjs; UX24 SUB-001..008; f62a293 CI 48096165716 |
| SUB-005 | P1 | Complete parent tree atomically | Pass | Pass | Pass | Pass | core.test.mjs; task-tree.test.mjs; UX24 SUB-001..008; f62a293 CI 48096165716 |
| SUB-006 | P1 | Reopen or undo completion tree | Pass | Pass | Pass | Pass | core.test.mjs; task-tree.test.mjs; UX24 SUB-001..008; f62a293 CI 48096165716 |
| SUB-007 | P1 | Archive parent without orphan data loss | Pass | Pass | Pass | Pass | core.test.mjs; task-tree.test.mjs; UX24 SUB-001..008; f62a293 CI 48096165716 |
| SUB-008 | P1 | Restore archived parent | Pass | Pass | Pass | Pass | core.test.mjs; task-tree.test.mjs; UX24 SUB-001..008; f62a293 CI 48096165716 |
| SUB-009 | P1 | Move child to other parent; reject cycles | Pass | Pass | Pass | Pass | task-parent.test.mjs; task-parent-options.test.mjs; UX24 SUB-009/010; b13f099 CI 48093396710 |
| SUB-010 | P1 | Promote child to root; correct scope and rank | Pass | Pass | Pass | Pass | task-parent.test.mjs; task-parent-options.test.mjs; UX24 SUB-009/010; b13f099 CI 48093396710 |
| SUB-011 | P1 | Move parent between projects/sections with descendants; explicit scope semantics | Pass | Pass | Pass | Pass | move-task-tree.mjs; core.test.mjs; b13f099 CI 48093396710 |
| SUB-012 | P1 | Handle orphan/cyclic imported records without silently dropping tasks | Added (fallback) | Added (fallback) | Core imported-link test added | Pending | task-tree.test.mjs; browser missing-parent case; imported cycle UI pending; new simulated imported-cycle/missing-link read browser candidate, not a D1 migration test |

## Stage II · FILTER

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| FILTER-001 | P1 | Search text in visible task fields | Added | Added | Added (as applicable) | Added | browser smoke UX24 FILTER-001; saved-filters.test.mjs / section-batch.test.mjs as applicable |
| FILTER-002 | P1 | Filter exact label, project, status and priority | Added | Added | Added (as applicable) | Added | browser smoke UX24 FILTER-002; saved-filters.test.mjs / section-batch.test.mjs as applicable |
| FILTER-003 | P1 | Combine filters and dates; clear independently | Added | Added | Added (as applicable) | Added | browser smoke UX24 FILTER-003; saved-filters.test.mjs / section-batch.test.mjs as applicable |
| FILTER-004 | P1 | Filter overdue vs scheduled vs deadline | Added | Added | Added (as applicable) | Added | browser smoke UX24 FILTER-004; saved-filters.test.mjs / section-batch.test.mjs as applicable |
| FILTER-005 | P1 | Save/rename/update criteria/remove filter | Added | Added | Added (as applicable) | Added | browser smoke UX24 FILTER-005; saved-filters.test.mjs / section-batch.test.mjs as applicable; in-place update with same identity and reload test added |
| FILTER-006 | P1 | Pin/unpin saved filter | Added | Added | Added (as applicable) | Added | browser smoke UX24 FILTER-006; saved-filters.test.mjs / section-batch.test.mjs as applicable |
| FILTER-007 | P1 | Apply saved filter via sidebar/Browse/palette | Added | Added | Added (as applicable) | Added | browser smoke UX24 FILTER-007; saved-filters.test.mjs / section-batch.test.mjs as applicable |
| FILTER-008 | P1 | Handle missing project/label reference | Added | Added | Added (as applicable) | Added | browser smoke UX24 FILTER-008; saved-filters.test.mjs / section-batch.test.mjs as applicable |
| FILTER-009 | P1 | Show truthful empty and partial results | Added | Added | Added (as applicable) | Added | browser smoke UX24 FILTER-009; full CI pending |
| FILTER-010 | P1 | Filter persistence across reload; disclose local-only scope | Added | Added | Added (as applicable) | Added | browser smoke UX24 FILTER-010; saved-filters.test.mjs / section-batch.test.mjs as applicable |

## Stage II — owner decision (2026-12-08)

CI 48143480260 on ca51b5c: all desktop scenarios reached the final marker, 309/309 unit/integration, production build, Worker validation, quality, and baseline WebKit passed. Touch reached SEC-010, where the drag overlay was not visible; later touch cases did not execute. Owner explicitly approved proceeding to Stage III and completing remaining Stage II checks manually. This is a scope/gate decision, not a PASS for unexecuted cases. The original automated acceptance remains enabled. Physical iOS and native touch drag remain manual checks.

## Stage III — implementation decisions

- Today shows each due/planned task once; only past deadlines count as overdue. Multi-day events are visible on every intersecting local day, with exclusive midnight end. Partial empty results are labeled as loaded-record results.
- Week and Calendar share the existing revision-checked schedule mutation, optimistic projection, rejection rollback and exact-key receipt retry. Explicit time survives a move. A nonexistent destination wall time is rejected; an ambiguous fall-back time uses the earlier instant (ECMAScript local-time disambiguation). No date mutation changes the deadline. The existing recurrence cadence is not changed in this stage.
- Calendar scheduled entries have a dedicated drag handle and a date-picker Move action in the selected-day agenda. Drag to a date cell or timeline day heading; deadlines and events are edited in their inspectors, never silently rescheduled. Touch drag is deliberate (hold handle); ordinary scrolling remains available. Calendar move uses the same durable record identity and existing in-memory retry journal.
- Generic datetime fields retain invalid wall-time drafts and reject them before sending the write; Event start/end are checked before submit. Multi-day expansion is restricted to visible calendar dates, avoiding unbounded work.
- Separate Stage III browser suite runs even if the earlier Stage II suite stops. Added unit and browser cases are not claimed PASS before CI results. Real devices, full DST-browser/physical keyboard coverage and any unexecuted scenarios remain manual/pending.

## Stage III · TODAY

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TODAY-001 | P1 | Due today only | Pass | Pass | Pending | Pending | Added: date model and Stage III browser; CI 48147357878 Stage III desktop/touch markers. |
| TODAY-002 | P1 | Scheduled today only | Pass | Pass | Pending | Pending | Added: date model and Stage III browser; CI 48147357878 Stage III desktop/touch markers. |
| TODAY-003 | P1 | Both due and scheduled today without duplicate task | Pass | Pass | Pending | Pending | Added: date model and Stage III browser; CI 48147357878 Stage III desktop/touch markers. |
| TODAY-004 | P1 | Overdue deadline | Pass | Pass | Pending | Pending | Added: date model and Stage III browser; CI 48147357878 Stage III desktop/touch markers. |
| TODAY-005 | P1 | Past scheduled day with no deadline | Pass | Pass | Pending | Pending | Added: date model and Stage III browser; CI 48147357878 Stage III desktop/touch markers. |
| TODAY-006 | P1 | Today's events and empty day | Pass | Pass | Pending | Pending | Added: event segment and Stage III browser; CI 48147357878 Stage III desktop/touch markers. |
| TODAY-007 | P1 | Create Today task with selected default date | Pending | Pending | Pending | Pending | Existing CI 105 desktop TASK-001 creation evidence |
| TODAY-008 | P1 | Reschedule out of Today; correct disappearance | Pending | Pending | Pending | Pending | Added: calendar schedule move preserving due date; Today membership model |
| TODAY-009 | P1 | Complete/archive/reopen/undo and refresh | Pending | Pending | Pending | Pending | Existing CI 105 desktop TASK-016/017/019/020/021/022 |
| TODAY-010 | P1 | Filter tasks/events and clear | Pending | Pending | Pending | Pending | Not yet assigned |

## Stage III · WEEK

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| WEEK-001 | P1 | Previous/current/next week and year boundary | Pending | Pending | Pending | Pending | Added: local week/year/DST date model |
| WEEK-002 | P1 | Create task in each of seven days | Pass | Pass | Pending | Pending | Added: Stage III browser all seven dates; CI 48147357878 Stage III desktop/touch markers. |
| WEEK-003 | P1 | Move between days via pointer and touch | Pending | Pending | Pending | Pending | Mouse and touch sensors; native touch drag requires manual verification |
| WEEK-004 | P1 | Move to Unscheduled and back | Pass | Pass | Pending | Pending | Added: Stage III browser unschedule and return; CI 48147357878 Stage III desktop/touch markers. |
| WEEK-005 | P1 | Preserve explicit time, deadline, project and labels | Pass | Pass | Pending | Pending | Added: Stage III browser and checked local-time model; CI 48147357878 Stage III desktop/touch markers. |
| WEEK-006 | P1 | Group/search unscheduled by project | Pass | Pass | Pending | Pending | Added: Stage III browser pool project/search; existing model tests; CI 48147357878 Stage III desktop/touch markers. |
| WEEK-007 | P1 | Other dates visible and movable | Pending | Pending | Pending | Pending | Not yet assigned |
| WEEK-008 | P1 | Multi-select and batch schedule; mixed failures reported | Pending | Pending | Pending | Pending | Not yet assigned |
| WEEK-009 | P1 | Day/Week toggle on phone and seven-day desktop layout | Pass | Pass | Pending | Pending | Added: Stage III browser Week/Day and seven lanes; CI 48147357878 Stage III desktop/touch markers. |
| WEEK-010 | P1 | Scroll to last day and access Add task | Pass | Pass | Pending | Pending | Added: Stage III browser last-day create / contained scroll; CI 48147357878 Stage III desktop/touch markers. |
| WEEK-011 | P1 | Move during slow response; optimistic projection without Saving label | Pending | Pending | Pending | Pending | Not yet assigned |
| WEEK-012 | P1 | Revision conflict restores last confirmed date | Pending | Pending | Pending | Pending | Not yet assigned |
| WEEK-013 | P1 | Unknown response retries same request | Pending | Pending | Pending | Pending | Not yet assigned |
| WEEK-014 | P1 | Cancel drag; no write | Pending | Pending | Pending | Pending | Not yet assigned |
| WEEK-015 | P1 | Partial source and high task count; no false completeness | Pending | Pending | Pending | Pending | Not yet assigned |

## Stage III · CAL

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CAL-001 | P1 | Month/Week/Day retain selected date | Pass | Pass | Pending | Pending | Added: Stage III browser mode anchor; CI 48147357878 Stage III desktop/touch markers. |
| CAL-002 | P1 | Navigate across month/year boundaries | Pending | Pending | Pending | Pending | Added: month/week/year model |
| CAL-003 | P1 | Toggle independent Event/Deadline/Scheduled layers | Pass | Pass | Pending | Pending | Added: Stage III browser separate layers; CI 48147357878 Stage III desktop/touch markers. |
| CAL-004 | P1 | Create all-day task from selected day | Pending | Pending | Pending | Pending | Existing CI 105 desktop TASK-001; date model |
| CAL-005 | P1 | Create timed task from hour slot | Pending | Pending | Pending | Pending | Existing calendar slot; date model |
| CAL-006 | P1 | Create deadline-only task; no scheduled_at | Pending | Pending | Pending | Pending | Added: independent deadline defaults test |
| CAL-007 | P1 | Edit or clear deadline | Pending | Pending | Pending | Pending | Not yet assigned |
| CAL-008 | P1 | Edit planned time; no implicit deadline change | Pass | Pass | Pending | Pending | Added: Stage III browser date move and exact deadline/time retention; CI 48147357878 Stage III desktop/touch markers. |
| CAL-009 | P1 | Create event with start/end | Pending | Pending | Pending | Pending | Added: Event start/end and wall-time validation |
| CAL-010 | P1 | Edit, move and archive event | Pending | Pending | Pending | Pending | Existing inspector; new wall-time/end validation |
| CAL-011 | P1 | Multi-day event display and midnight boundary | Pass | Pass | Pending | Pending | Added: bounded multi-day segments and Stage III browser; CI 48147357878 Stage III desktop/touch markers. |
| CAL-012 | P1 | Several overlapping events/tasks remain readable | Pending | Pending | Pending | Pending | Not yet assigned |
| CAL-013 | P1 | Complete/archive task from calendar entry or inspector | Pending | Pending | Pending | Pending | Not yet assigned |
| CAL-014 | P1 | Move task/day via calendar with accessible alternative | Pass (date form) | Pass (date form) | Pending | Pending | Added: accessible date form and native date-cell/header drag; touch drag manual; native drag not verified; CI 107. |
| CAL-015 | P1 | Time-zone/DST transitions and unavailable wall times | Pending | Pending | Pending | Pending | Added: Helsinki DST subprocess tests; explicit earlier repeated hour |
| CAL-016 | P1 | All-day remains visible when hourly grid scrolls | Pending | Pending | Pending | Pending | Not yet assigned |
| CAL-017 | P1 | Month overflow/agenda and mobile horizontal scroll contained | Pending | Pending | Pending | Pending | Existing mobile agenda; Stage III scroll checks |
| CAL-018 | P1 | Filter applied to all three modes | Pending | Pending | Pending | Pending | Not yet assigned |
| CAL-019 | P1 | Change date through MCP then refresh calendar | Pending | Pending | Pending | Pending | Existing cache test; remaining external-edit acceptance pending |

## Stage III — CI 107 evidence

On 2f056e5, CI 48147357878 passed quality, 315/315 unit/integration, production build, Worker verification, baseline WebKit and the independent Stage III browser suite on desktop and touch. The overall run remained red at the earlier Stage II native touch drag overlay. The owner previously accepted manual completion of remaining Stage II checks; no test was disabled. Stage III native drag and unexecuted boundary cases are not promoted to PASS.

## Stage IV — implementation decisions

- Archive and restore are noncascading; related records retain IDs and original links. Restore an archived collection before restoring its rows. Generic archived records open a restore-only inspector with the same revision and receipt contract. Provider and automation records are read-only in UI, not arbitrary CRUD.
- Existing collection fields are additive-only, as required by Core. Labels and additional options/fields can change; stable keys, types, targets and existing options cannot be removed or changed. No destructive schema migration is introduced. Search/sort operate on loaded rows only; missing values sort last. Extra credit is allowed; negative study scores are rejected on new UI edits.
- Cross-area links are explicit, not automatically rewritten. Subject panel failures are isolated, with Retry; failed row sources do not masquerade as an empty study area.
- Page builder exposes formulas via controls and retains advanced JSON. Referenced formulas cannot be deleted until usage is removed. Archived/missing source scopes are reported per block. Partial source totals are labeled as loaded-record results.
- More exposes Routines, Metrics, Daily plans, Weekly plans, Reviews and Decisions. Their creation/editing uses existing Core contracts; actual routine occurrence generation, orchestration and approval policies remain existing GPT/Core workflows. No new integrations or schema migrations.
- New Stage IV tests are candidates until the canonical CI reports success. Physical devices, native gestures and all unexecuted cases remain manual/pending.

## Stage IV · SPACE

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SPACE-001 | P1 | Create, rename, describe and archive Area | Pending | Pending | Pending | Pending | Not yet assigned |
| SPACE-002 | P1 | Choose task/study/finance view independent of area name | Pending | Pending | Pending | Pending | Not yet assigned |
| SPACE-003 | P1 | Create, rename, describe and archive Project | Pending | Pending | Pending | Pending | Not yet assigned |
| SPACE-004 | P1 | Create, rename, edit progress and archive Goal | Pending | Pending | Pending | Pending | Not yet assigned |
| SPACE-005 | P1 | Create standalone project and attach/detach goal | Pending | Pending | Pending | Pending | Not yet assigned |
| SPACE-006 | P1 | Move project/goal between areas and verify tree | Pending | Pending | Pending | Pending | Added: Independent area/goal links preserved; cross-area warning in editor. |
| SPACE-007 | P1 | Set/clear progress and target date | Pending | Pending | Pending | Pending | Not yet assigned |
| SPACE-008 | P1 | Pin/unpin area/project/goal/page | Pending | Pending | Pending | Pending | Not yet assigned |
| SPACE-009 | P1 | Archive area with child records; clear non-cascading behavior | Pending | Pending | Pending | Pending | Added: Noncascading archive and explicit restore; core fixture added. |
| SPACE-010 | P1 | Archive project with unfinished tasks; preserve/reassign by explicit choice | Pending | Pending | Pending | Pending | Added: Archive preserves unfinished tasks; original relations remain; global tasks searchable. |
| SPACE-011 | P1 | Restore non-task archived record via UI | Pending | Pending | Pending | Pending | Added: Generic restore from Archive added, revision/receipt uses existing editor. |
| SPACE-012 | P1 | Cross-area reference validation and stale linked records | Pending | Pending | Pending | Pending | Added: Cross-area goal relationship warning; unavailable dashboard source isolated. |
| SPACE-013 | P1 | Empty area/project/goal clear actions | Pending | Pending | Pending | Pending | Not yet assigned |
| SPACE-014 | P1 | Create from context and show new entity without manual refresh | Pending | Pending | Pending | Pending | Not yet assigned |

## Stage IV · STUDY

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| STUDY-001 | P1 | Create study area and select/create subject collection | Pending | Pending | Pending | Pending | Not yet assigned |
| STUDY-002 | P1 | Create and rename subject | Pending | Pending | Pending | Pending | Not yet assigned |
| STUDY-003 | P1 | Edit points, maximum, status, deadline, teacher and material URL | Pending | Pending | Pending | Pending | Not yet assigned |
| STUDY-004 | P1 | Reject invalid numeric input and unsafe links | Pending | Pending | Pending | Pending | Added: Negative scores rejected by UI; extra credit allowed, percent capped visually. |
| STUDY-005 | P1 | Archive and restore subject with associated tasks/notes | Pending | Pending | Pending | Pending | Added: Generic archive/restore rows, noncascading. |
| STUDY-006 | P1 | Create task/note within subject | Pending | Pending | Pending | Pending | Not yet assigned |
| STUDY-007 | P1 | Edit and complete subject task | Pending | Pending | Pending | Pending | Not yet assigned |
| STUDY-008 | P1 | Move task between subjects; preserve project/area semantics | Pending | Pending | Pending | Pending | Not yet assigned |
| STUDY-009 | P1 | Expand multiple subjects, expand/collapse all | Pending | Pending | Pending | Pending | Not yet assigned |
| STUDY-010 | P1 | Lazy loading race and error retry for independent subject panels | Pending | Pending | Pending | Pending | Added: Per-subject error and retry, independent refresh; unit fixture added. |
| STUDY-011 | P1 | Rename area and collection; study mode preserved | Pending | Pending | Pending | Pending | Not yet assigned |
| STUDY-012 | P1 | Open study row from search without forced subject page | Pending | Pending | Pending | Pending | Added: Search and collection row open the correct editor; subject page has Edit subject. |
| STUDY-013 | P1 | Partial subjects, missing collection or archived linked page | Pending | Pending | Pending | Pending | Added: Row-source failure isolated; retry and partial label. |
| STUDY-014 | P1 | MCP writes grades and notes; UI refresh | Pending | Pending | Pending | Pending | Not yet assigned |

## Stage IV · COL

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| COL-001 | P1 | Create collection with supported field types | Pending | Pending | Pending | Pending | Added: Structured field editor + JSON fallback; Core validation. |
| COL-002 | P1 | Rename and edit description from collection page | Pass | Pending | Pending | Pending | Added: Edit collection on collection page.; CI 48152067004 desktop schema editor marker. |
| COL-003 | P1 | Add field and preserve existing row values | Pass | Pending | Pending | Pending | Added: Additive schema editor and unit fixture.; CI 48152067004 desktop schema editor marker. |
| COL-004 | P1 | Rename field label without changing stable key | Pass | Pending | Pending | Pending | Added: Stable keys, editable labels; unit fixture.; CI 48152067004 desktop schema editor marker. |
| COL-005 | P1 | Remove field with explicit impact warning | Pass | Pending | Pending | Pending | Added: Existing field removal blocked; no destructive migration.; CI 48152067004 desktop schema editor marker. |
| COL-006 | P1 | Change field type; validate existing values | Pass | Pending | Pending | Pending | Added: Existing field type/target changes blocked; no silent coercion.; CI 48152067004 desktop schema editor marker. |
| COL-007 | P1 | Create row with required fields | Pending | Pending | Pending | Pending | Not yet assigned |
| COL-008 | P1 | Edit text/number/date/status/checkbox and other supported types | Pass | Pending | Pending | Pending | Added: Typed multi-select, URL, rating and relation controls.; CI 48157608463 desktop typed row/viewport marker.
| COL-009 | P1 | Search and sort rows | Pending | Pending | Pending | Pending | Added: Display-only sorting and view search; stable missing values last. |
| COL-010 | P1 | Archive/restore row | Pending | Pending | Pending | Pending | Added: Row archive and restore; parent collection first if archived. |
| COL-011 | P1 | Archive/restore collection with rows | Pending | Pending | Pending | Pending | Added: Collection archive/restore preserves members; core fixture. |
| COL-012 | P1 | Open large/wide collection on phone | Pass | Pending | Pending | Pending | Not yet assigned; CI 48157608463 desktop typed row/viewport marker.
| COL-013 | P1 | Invalid schema and duplicate field keys; preserve previous data | Pass | Pending | Pending | Pending | Added: Schema validator; raw draft retained on rejection.; CI 48152067004 desktop schema editor marker. |
| COL-014 | P1 | MCP-created collection appears in UI | Pending | Pending | Pending | Pending | Not yet assigned |

## Stage IV · BUILD

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| BUILD-001 | P1 | Create page from empty layout and template | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-002 | P1 | Add each Table/List/Board/Calendar/Chart/Metric/Text block | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-003 | P1 | Select/edit/remove block | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-004 | P1 | Reorder via drag and keyboard/menu | Pending | Pending | Pending | Pending | Added: Separate mouse/touch sensors and existing accessible up/down buttons. |
| BUILD-005 | P1 | Change width one/two columns | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-006 | P1 | Configure source, project/area/collection/plan scope | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-007 | P1 | Configure applicable filter, sort, group, column, formula and aggregation | Pending | Pending | Pending | Pending | Added: Visual formulas, stable keys and referenced-removal guard. |
| BUILD-008 | P1 | Preview read-only; no mutation side effects | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-009 | P1 | Preview invalid/partial/error sources honestly | Pending | Pending | Pending | Pending | Added: Unavailable scoped sources isolated and deduplicated; partial totals labeled. |
| BUILD-010 | P1 | Save and reload unchanged layout | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-011 | P1 | Cancel edits and template replacement | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-012 | P1 | History load and restore draft with current CAS revision | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-013 | P1 | Set/unset home page and resolve multiple flags | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-014 | P1 | Attach/detach page to area | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-015 | P1 | Edit every applicable builder control on touch | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-016 | P1 | Render and operate all dashboard blocks on mobile | Pending | Pending | Pending | Pending | Not yet assigned |
| BUILD-017 | P1 | MCP layout update preserves stable keys and UI visibility | Pending | Pending | Pending | Pending | Not yet assigned |

## Stage IV · OTHER

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OTHER-001 | P1 | Journal create/edit/date/filter/archive/restore | Pending | Pending | Pending | Pending | Not yet assigned |
| OTHER-002 | P1 | Income and expense create/edit/currency/amount validation | Pending | Pending | Pending | Pending | Not yet assigned |
| OTHER-003 | P1 | Multiple currencies displayed without implicit conversion | Pending | Pending | Pending | Pending | Not yet assigned |
| OTHER-004 | P1 | Metric create/edit/visualize | Pending | Pending | Pending | Pending | Added: Metrics reachable in More; chart via page builder. |
| OTHER-005 | P1 | Routine create/edit/next occurrence and linked task | Pending | Pending | Pending | Pending | Added: Routine list/editor; actual occurrence generation remains GPT/Core workflow. |
| OTHER-006 | P1 | DailyPlan create/edit/approve/close | Pending | Pending | Pending | Pending | Added: Daily plans list/editor + date defaults and linked-record chooser. |
| OTHER-007 | P1 | WeeklyPlan create/edit/approve/close | Pending | Pending | Pending | Pending | Added: Weekly plans list/editor + Monday default and linked-record chooser. |
| OTHER-008 | P1 | Review and Decision create/edit/read | Pending | Pending | Pending | Pending | Added: Reviews and Decisions reachable in More; date defaults. |
| OTHER-009 | P1 | Activity pagination and open existing/archived records | Pending | Pending | Pending | Pending | Not yet assigned |
| OTHER-010 | P1 | Integration state and operation status display; no unauthorized external action | Pending | Pending | Pending | Pending | Added: Provider history read-only in UI. |
| OTHER-011 | P1 | AutomationRun history and failure status; no fabricated execution | Pending | Pending | Pending | Pending | Added: Automation history read-only in UI. |
| OTHER-012 | P1 | Inventory remaining schema kinds and decide manual UI vs GPT-only | Pending | Pending | Pending | Pending | Added: User record kinds and archive mapped; provider records read-only. |

## Stage V · SAVE

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SAVE-001 | P0 | Delayed response; one logical operation and responsive UI | Pending | Pending | Pending | Pending | Added: Synchronous ref lock in modal/task editors; browser holds response and dispatches duplicate clicks. |
| SAVE-002 | P0 | Server committed but receipt lost; retry identical args/key | Pending | Pass (rename) | Pass (same key/revision) | Pending | Added: Immutable retry request survives unknown receipt and subsequent authorization rejection; browser + API test. |
| SAVE-003 | P0 | Definite rejection; retain last confirmed data and draft | Pending | Pending | Pending | Pending | Added: Definite errors retain draft in open editor; conflict case exercises losing draft. |
| SAVE-004 | P0 | Concurrent revision conflict between two clients | Pending | Pending | Pending | Pending | Added: Core CAS and two independently loaded browser contexts; refresh after conflict. |
| SAVE-005 | P0 | Double click/tap; no duplicate create | Pending | Pending | Pending | Pending | Added: Two click events dispatched before React can rerender; exact one creation assertion. |
| SAVE-006 | P0 | Navigate during mutation; confirmed update reaches active view | Pending | Pending | Pending | Pending | Added: Origin route guard on confirmed page creation/archive; delayed receipt test. |
| SAVE-007 | P0 | Reload during uncertain outcome; reconciliation strategy explicit | Pending | Pending | Pending | Pending | Added: Tab-session metadata only; beforeunload warning and manual Activity reconciliation. No stored payload or automatic retry after reload. |
| SAVE-008 | P0 | Out-of-order list responses never overwrite newer revision | Pending | Pending | Pending | Pending | Added: Existing generation guards, revision-aware merges and delayed calendar read DOM tests. Exact out-of-order browser scenario still pending. |
| SAVE-009 | P0 | Authorization expired; no misleading success | Pending | Pending | Pending | Pending | Added: HTTP 401/403 typed definite error on first attempt; previous unknown stays unknown until same-key replay. API + browser tests. |
| SAVE-010 | P0 | Background refresh error retains confirmed snapshot | Pending | Pending | Pending | Pending | Added: Background read failure retains confirmed snapshot; browser retry test. |
| SAVE-011 | P0 | Simultaneous unknown operations retain independent recovery | Pending | Pending | Pending | Pending | Added: Independent marker identities tested with two interrupted keys; simultaneous live mutations still need browser acceptance. |
| SAVE-012 | P0 | Partial multi-step operation reports exactly what committed | Pending | Pending | Pending | Pending | Added: Capture transfer keeps confirmed create receipt and retries only archive; definite partial completion reported; existing section journals retained. |

## Stage V · SYNC

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SYNC-001 | P0 | Desktop create, mobile refresh and edit | Pending | Pending | Pending | Pending | Added: Two browser contexts: desktop creates, touch refreshes/edits, desktop rereads. |
| SYNC-002 | P0 | Mobile create, desktop refresh and archive | Pending | Pending | Pending | Pending | Added: Touch creates, desktop archives, touch Archive sees same ID. |
| SYNC-003 | P0 | MCP create, UI edit, MCP read confirmed revision | Pending | Pending | Pending | Pending | Added: Actual MCP create/web HTTP update/MCP get fixture; browser mutation separately tested. |
| SYNC-004 | P0 | MCP archive/restore and UI refresh | Pending | Pending | Pending | Pending | Added: Actual MCP archive/restore and web HTTP read fixture; UI refresh round trip pending. |
| SYNC-005 | P0 | Concurrent edit in separate browser contexts with CAS | Pending | Pending | Pending | Pending | Added: Competing project editors in separate contexts; loser draft retained, revision monotonic. |
| SYNC-006 | P0 | Cross-device favorite/navigation tree refresh | Pending | Pending | Pending | Pending | Added: Existing server-backed favorites and refresh; cross-device acceptance pending. |
| SYNC-007 | P0 | Dashboard and collection writes propagate to both clients | Pending | Pending | Pending | Pending | Added: Existing collection/page receipt handling; cross-device acceptance pending. |
| SYNC-008 | P0 | Preserve Telegram read-only and owner-only guards, 13 Telegram / 10 LifeOS tools | Pending | Pending | Pending | Pending | Added: Existing canonical MCP catalog/security suite; exact candidate CI required. |

## Stage V · EDGE

| ID | Priority | Expected user outcome | Desktop | Touch | Core | Persistence | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| EDGE-001 | P1 | Empty DB and first record setup | Pending | Pending | Pending | Pending | Added: Existing Core empty database fixture; full empty UI workflow pending. |
| EDGE-002 | P1 | One record, 50, 250 and more than 250 records | Pending | Pending | Pending | Pending | Added: Existing pagination tests and bounded-source simulation; full seeded browser matrix pending. |
| EDGE-003 | P1 | Dozens of sections and deep task tree | Pending | Pending | Pending | Pending | Added: Existing deep-tree, dense-rank Core fixtures and Stage II desktop evidence; native touch drag unresolved. |
| EDGE-004 | P1 | Long names, Unicode, duplicated titles and unsafe HTML input | Pending | Pending | Pending | Pending | Added: Earlier literal Unicode/markup and identity browser evidence; full multi-device boundary matrix pending. |
| EDGE-005 | P1 | Missing/archived references, malformed IDs and unknown route | Pending | Pending | Pending | Pending | Added: Earlier wrong-kind and unavailable routes, malformed route/unit tests; fresh run required. |
| EDGE-006 | P1 | Long collection and maximum supported block count | Pending | Pending | Pending | Pending | Added: Existing maximum layout/collection schema validators; maximum-row mobile interaction pending. |
| EDGE-007 | P1 | Desktop 1280/1440/1920/3440 and keyboard-only | Pending | Pending | Pending | Pending | Added: Viewport smoke at 1280/1440/1920/3440; editor Escape; complete keyboard workflows pending. |
| EDGE-008 | P1 | Tablet portrait/landscape with touch and no hover | Pending | Pending | Pending | Pending | Added: Touch context resized to 768/1024 portrait/landscape; editor smoke, physical tablet pending. |
| EDGE-009 | P1 | Mobile 360×640/390×844/430×932 with touch | Pending | Pending | Pending | Pending | Added: Touch context resized to 360/390/430 and editor overflow/cancel checks. |
| EDGE-010 | P1 | Native iOS Safari/WebKit and software keyboard; record limitations if unavailable | Pending | Pending | Pending | Pending | Added: Existing Stage I WebKit smoke, not full physical iOS; hardware/keyboard manual. |
| EDGE-011 | P1 | Reduced motion, focus order, screen-reader labels, contrast and minimum touch targets | Pending | Pending | Pending | Pending | Added: Existing accessibility controls and reduced-motion behavior; screen reader/contrast/manual acceptance pending. |
| EDGE-012 | P1 | Performance measured on cold and cached views with realistic data | Pending | Pending | Pending | Pending | Added: Existing performance browser suite; exact latest run timings required. |
| EDGE-013 | P1 | Final consolidated Node24, browser, Worker, artifact and deployment gate | Pending | Pending | Pending | Pending | Added: Canonical Node24/CI artifact gate; no merge or publication; release blocked until accepted or explicitly waived. |

Stage II section archive policy: archive the Section record, never its tasks. Existing memberships remain historical references, render in the unsectioned fallback while the section is inactive, and regroup on restore. Existing task updates/archive/restore are permitted with unchanged section references; new memberships are rejected against archived sections and checked at write commit. This preserves task revisions and avoids multi-record partial writes. UI/browser acceptance and missing-reference/order/repeat edge cases remain pending.

New children and repeated occurrences skip an archived historical section when the active section catalog is confirmed complete; with partial coverage the Core remains the validator. Existing task membership is not rewritten. Browser tests cover cancel/archive/restore, retained task data, editing in fallback, and successor creation with a lost receipt and exact replay; completion-receipt-loss and conflicting/reload recovery require further checks.

Section lifecycle retry ownership moved to an application-level in-memory journal. Unknown archive/restore outcomes retain the exact id, revision and mutation key across route changes, even when a confirmed read removes the original row. Conflicting section actions are disabled while the journal is pending. Added journal unit tests and lost-receipt scenarios for both archive and restore; full reload persistence remains outside this in-memory guarantee. Acceptance pending.

Stage II SUB-009/SUB-012 candidate: reject new parent links that reach the moving task, an existing cyclic chain, a dangling ancestor or a wrong-kind ancestor. Validate before mutation and repeat the same ancestry check in the guarded SQL write to prevent races. Unchanged imported links remain editable and can be detached to repair a cycle. Standalone SQLite checks passed locally (5/5); Core integration and browser controls not yet accepted. Reparenting controls and cross-scope subtree semantics remain pending.

Parent task picker: existing tasks can select another open task with identical project, area and subject, or become a root. Bounded reads offer title search and disclose partial/error states. Known descendants and cyclic chains are excluded; Core validates unknown ancestors at write time. Reparenting changes the explicit parent link only and clears rank, retaining the child's own section and all descendant records. It does not silently migrate cross-scope subtrees (SUB-011 pending). New browser acceptance and unit cases are added, not yet Pass.

Local verification: 8/8 isolated Node 22.16 tests (`task-parent.test.mjs`, `task-parent-options.test.mjs`), using the exact Git blobs for SQL and UI model. Corrected the case in which a known ancestor ID equals the edited task ID but the edited task record is absent from both loaded collections. Canonical Node 24 Core/Chromium/WebKit acceptance is still required.

SUB-011/SEC-011: added explicit web-only move_tree operation (existing endpoints and MCP tools unchanged). Editor offers opt-in subtree movement for root tasks when scope changes; otherwise only the selected task moves. Section drag/reorder uses the subtree operation for membership changes, retaining ordinary update for rank-only changes. Changed project/area/subject fields propagate to all descendants, even archived; unchanged independent relations and all parent links, status, dates and child ranks are preserved. Explicit destination section applies where compatible; incompatible descendant sections clear. Root-only, up to 50 tree records; the existing grouped receipt verifies the entire membership/revisions and section decisions at commit, with exact mutation replay. Tree completion now treats imported terminal statuses consistently and restoration only selects actual completion groups. Core tests added; browser acceptance remains pending.

Added desktop/touch browser acceptance for explicit root movement, destination grouping/reload, and opt-out independent movement. Unchanged descendant records are not rewritten when clearing a section already absent. Current acceptance remains pending.

CI 48090809934 on 8717d27: 287/287 unit/integration passed; desktop TASK-002/003/004/005/006/007/008/010 markers passed. Chromium acceptance stopped at TASK-011 because the open native Project popover intercepted the Section button; subsequent scenarios were not reached. ParentPicker also had a canonical Prettier diff. The next candidate uses the visible Done control before switching option panels and applies that exact formatting fix. Subtree move tests added; integrated acceptance pending.

SUB-005/006/007/008/012: completion now snapshots the complete descendant tree (up to 250 total/50 changed) and checks membership and revisions, including terminal or archived intermediaries, in the atomic receipt. Undo only selects the completion initiated by that exact root, not an ancestor's receipt. Parent archive remains intentionally noncascading, and independent archived children remain archived on restore. Visible cycles use one deterministic section fallback; missing-in-view parents and cycles receive a contextual explanation. Added Core and model tests; browser acceptance pending.

Verified checkpoint b13f099: CI 48093396710 quality/runtime success; 292/292 unit/integration, Chromium desktop and touch markers for all above accepted rows, and WebKit Stage I subset. WebKit does not yet cover the full Stage II sequence. Added browser procedures for SUB-001..008, with parent archive preserving independently archived descendants. The new completion snapshot implementation and recovery display still require fresh CI. No production deployment.

Verified checkpoint f62a293: CI 48096165716 completed success, 297/297 tests and Desktop/Touch SUB-001..008; Stage I WebKit subset passed. This iteration adds saved text/deadline criteria, cancelled task recovery, local rename and duplicate validation, missing-reference retention, complete empty-state messages and safe section order/conversion journals. New browser checks for scoped/ordered sections, saved filter CRUD/pin/palette/navigation, independent drafts and Week archive. All new acceptance markers are pending the next full CI. Physical iOS and full Stage II WebKit remain outside the verified scope. Dense-rank multi-write operations remain sequential with explicit partial failure receipts, not an atomic multi-root transaction. Browser-local filters are not synchronized across devices. The filtered aggregate Tasks view intentionally does not permit reordering; users reorder in original lists.

Added bounded-source simulation (250 records and continuation) for empty filtered results and rank lockout, and conflicting second-client revisions for both completion and archive Undo. Root membership changes now lock loaded open descendants in the local task order journal; definite/unknown dense-rank outcomes report confirmed-write counts. TASK-001/016 comprehensive route matrix, true touch dragging and full WebKit remain to be verified separately; no blanket PASS assigned.


Checkpoint 1a860c2: [CI 48118368032](https://github.com/NordCoder/gpt-driven-lifeos/actions/runs/48118368032) failed overall. Unit/integration 307/307, production bundle, Worker/D1, ESLint, API typecheck and Stage I WebKit smoke passed. Desktop reached the scoped section, rank, collapsed rename and legacy conversion cases; subsequent acceptance stopped at a stale locator for a nonexistent Use button. Touch Stage II did not finish. Formatter-only commit c4241e3 applies the exact six canonical diagnostics. The next candidate corrects the status locator, adds presentation-only sibling sorting (no persistent rank writes), in-place saved-filter criteria updates preserving identity/pin, route creation/edit coverage, actual emulated touch drag, dense-rank receipt recovery and simulated imported-link fallback. New assertions remain Added, not Pass, until execution. Physical iOS, full Stage II WebKit and genuine malformed-import D1 coverage remain unverified. No deployment.


CI 48138845920 on fb6138b (run 104): quality, 309/309 unit/integration, production build, Worker/D1 and baseline WebKit succeeded. Desktop additionally verified visual sorting without changing ranks, real pointer drag/menu order, mid-rebalance lost-receipt retry, scoped section creation, isolated task drafts, and literal Unicode/markup round trip. Chromium stopped before TASK-024: a synthetic task was inserted via Core while the browser remained on the same project hash, so navigation did not refresh the existing snapshot. Test fixture setup now explicitly refreshes after out-of-band insertions; no acceptance assertion is removed. Later desktop and full touch scenarios remain pending. No new product functionality or deployment in this corrective iteration.


## Stage V — release candidate notes

CI 48152067004 on f4dc5a2: 324/324 unit/integration, production build, Worker validation, API typecheck, ESLint, Stage III independent Chromium and baseline WebKit passed. Stage IV desktop schema editor scenarios COL-002/003/004/005/006/013 passed; the next locator for Related project failed because the native select lacked an explicit accessible name. This candidate adds the label and applies the exact canonical Prettier output for the subject loading hook. The pre-existing Stage II native touch drag overlay failure remains unresolved; its manual/menu alternatives are not evidence of native drag success.

Stage V changes are deliberately limited to persistence and synchronization: synchronous per-editor write locks, preserve immutable retry identity and distinguish an authorization failure before an original receipt can be looked up, reject malformed successful write receipts, guard receipt-triggered navigation by the current route, refresh after CAS conflict without replacing the unsaved draft, isolate cached task drafts by revision, and account for each Capture transfer step. No changes to server schema, migrations, MCP tools, Telegram read-only policy, or production hosting.

Reload recovery: sessionStorage holds only operation/key/time and an optional record ID, not task/record titles, form text, data payload, file/message contents, or credentials. A live unresolved request warns on page unload where supported. The original payload stays in memory; reload, tab close, or browser crash can lose it. A reloaded tab displays the persisted identities and Activity link for explicit manual reconciliation, not automatic replay. Storage-denied environments and tab closure may also lose the marker. No claim of durable cross-device request replay. Other multi-write operations retain their existing in-memory journals.

Stage V browser suite uses two isolated Chromium contexts backed by the same synthetic Core. MCP tests use actual LifeOS MCP and HTTP Core with synthetic records; they do not prove a deployed private Site. New cases are Added pending canonical CI. No blanket PASS, physical-device claim, or release authorization. Release requires owner decision on outstanding manual cases, all unexpected failures, and explicit deployment approval.

CI 48157608463 on 3dae622 (run 110): **330/330 unit/integration passed**, including all six new Stage V tests; production build, Worker verification, ESLint, API typecheck, independent Stage III and baseline WebKit passed. Prettier output for four files was applied exactly in a separate formatter commit. Stage IV desktop schema editor and typed collection row/viewport markers passed; archive filter's native select lacked an explicit accessible name, corrected in the next candidate. Stage V browser run stopped on the delayed-save test because a locator still looked for Create after the button became Saving…; the test now locates the actual disabled Saving… control, without changing its assertions. No later Stage V browser cases are marked PASS. Existing native touch drag failure remains, as do physical-device checks. The final candidate requires another canonical run; no verified deployment artifact and no publication.
