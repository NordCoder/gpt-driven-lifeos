# Task interaction redesign — stage 3/4

Reference: modern Todoist iOS Quick Add and Task View, researched from official documentation and published imagery. No live native iPhone reference or physical-device measurements were available. Preserve the existing LifeOS dark design tokens and server semantics instead of claiming pixel-perfect native parity.

## Implemented mobile surfaces

- Global Task creation and contextual add from lists/sections/Week share a compact bottom sheet. Global Add record menu still exposes non-task record types.
- Empty quick add focuses the name. Description expands inline, property chips reveal on input, more properties expand horizontally, and submission uses a single arrow with accessible Add task text. Property editors share the same draft, return without data loss and use an internal panel rather than native browser select popups for project, area, subject, section and parent.
- Task View is read-first, with task completion, project/section context, separate title/description/property editors, a task action menu, child creation/navigation and show/hide completed subtasks. Each confirmed edit stays in the task view. Each property patch updates only the selected field(s); scope movement and optional descendant moves preserve Core rules.
- Original CAS, immutable mutation keys, unknown-result retries and in-memory drafts retained. No storage, schema, auth, MCP or deployment changes. Existing LifeOS title-intent syntax, deadline and scheduled-date meanings are retained; unsupported Todoist reminders/comments/assignees are not simulated.
- Open compact presentation stays fixed through resize to avoid discarding a draft. Keyboard-safe inputs, safe areas and reduced-motion behavior use existing browser APIs. Grabber supports downward dismissal; native OS sheet physics and iOS haptics are not implemented.

## Acceptance

New isolated tests: mobile-task-patch.test.mjs and scripts/lifeos-mobile-task-browser.py (Chromium + WebKit, synthetic Core). Unit assertions cover isolated field writes, scope clearing and child inheritance. Browser scenarios cover read-first task detail, title/priority writes, canceled description, child creation/navigation/completion, contextual creation, search, resize and lost receipt replay. WebKit/Stage III test selectors migrated for contextual sheet creation. Existing broad legacy touch smoke still contains assertions against the superseded all-fields task form and native select/inline surfaces; migrate these during final integrated acceptance rather than disabling them. Existing desktop behavior unchanged in this stage. Physical iPhone/keyboard/gestures, exact native dimensions and animation fidelity are unverified.

Next: stage 4/4 desktop Quick Add, inline create/edit, and Task View. No production deployment until owner approval and consolidated acceptance.

## CI 112 evidence (0b257b6)

333/333 unit and integration tests passed; production build, Worker verification, ESLint, API typecheck, independent Stage III planning (desktop/touch), Stage IV workspace acceptance (desktop/touch), and existing WebKit mobile smoke including CSP passed. Chromium mobile task acceptance passed read view, isolated priority patch, title/description cancellation, child creation/navigation/completion. It then stopped at a test locator for a hidden task-name textbox while the project sheet was open during rotation; the corrected locator reads the same retained input directly. The remaining focused creation/retry checks and WebKit focused suite require rerun. Applied the canonical formatter output to eight files in a separate commit. The broad legacy suite stopped at the former always-visible Labels button; migrated that case to More properties and inline description. Further legacy touch editor assertions need migration to the new read-first/property-sheet model. Existing Stage V reload/Activity acceptance also stopped independently; not changed here. No release artifact verified, no deployment.

## Stage 4/4 — desktop task surfaces

- Shared TaskEditor and Task View remain the only form/model implementations. Desktop global Quick Add is a compact modal; Q opens it, ArrowDown reveals description, Shift+ArrowDown shows more properties, parameters reveal on input, and native selects are replaced by searchable options.
- Desktop list creation remains inline. Enter submits and opens a fresh empty composer in the same original context, while Add task or Ctrl+Enter submits and closes. Inline editing uses the same composer and app-level journal; Alt+click, Ctrl/Cmd+E on a focused title, hover pencil, or Edit inline menu. Cancel/Escape does not write.
- Desktop detail uses a persistent two-column dialog, independently scrollable task contents and properties, field-specific writes, anchored property popovers, content editing, child creation/navigation and completion, and previous/next navigation within the loaded same-scope sibling set.
- Safety: preserve expected_revision, immutable retry keys and original creation context; keep view open after confirmed individual field edit. No Core/MCP/schema or auth changes. Do not invent unsupported reminders/comments. Do not claim exact native parity: arbitrary above/below insertion, comprehensive Todoist keyboard bindings, native system-wide shortcut, exact order under all filters and gesture physics are not implemented. Existing manual ordering remains available.

Desktop acceptance: scripts/lifeos-desktop-task-browser.py, isolated fixture and real Chromium, including Quick Add, inline sequential creation, inline lost response exact replay, task detail field patch and children. Run through --desktop-task-only. CI 113 on f129965 verified 334/334 unit tests, quality and focused mobile task suite on Chromium and WebKit. Legacy broad suite and preexisting Stage V reload acceptance still failed before stage 4; do not treat this branch as deployment-ready without consolidated acceptance. No production deployment.
