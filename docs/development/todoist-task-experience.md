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
