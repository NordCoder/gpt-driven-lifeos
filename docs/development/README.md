# Architecture refactor

Baseline: `8f333a4c0360e0431c07c9033c3aeecf48e6cbff`.

The phase checkpoints below describe the refactor at the time of each handoff. For current setup, strict type checking and verification, follow the [frontend quality guide](quality.md) and [CI workflow](../../.github/workflows/ci.yml).

## Phase I — cleanup
- Retire the old workspace renderer and its browser-only smoke scripts.
- Preserve the React UI, Core tests, runtime tests, API contracts and Telegram administration.
- Move historical documents out of the root.
- Make deployment and UI assets generated outputs.

## Subsequent work
1. Establish formatting, lint, type checking and reproducible browser fixtures.
2. Extract typed API contracts, query/mutation state and routing.
3. Introduce semantic design tokens, CSS Modules and reusable primitives.
4. Decompose React pages and features incrementally, preserving active behavior.
5. Organize backend modules and establish CI, final test and deployment gates.

Owner requested one full test campaign at the end. Do not describe a phase as tested without actual execution or deploy intermediate states.

Retired workspace-only browser scripts are removed, not counted as passed. Replace relevant active-product scenarios with React browser tests at final acceptance. Shared layout validation and MCP tests are deliberately retained.

## Current checkpoint

Quality-tool configuration and first layout decomposition are in place. See [quality.md](quality.md) for the pending npm bootstrap and mechanical formatting. Navigation no longer redirects to the retired workspace. Task intent and record-context tests import the actual functions.

## Phase II checkpoint — API and state ownership

- Browser transport, revision/mutation types and bounded cursor pagination: `lifeos/ui/shared/api/`.
- Route query composition, confirmed-record merging and workspace state ownership: `lifeos/ui/app/model/`.
- Editor project lookup: `features/record-editor/useEditorProjects.mjs`.
- Task completion, recurrence, scheduling and their stable mutation journals: `features/task-mutations/useTaskMutations.mjs`. No change to server validation, API URLs or persistence.
- Retain the existing cache rather than introducing TanStack Query before equivalent tests exist. No automatic write retries. TypeScript bootstrap and actual type checking remain pending.

Added API/pagination/view-query/record reconciliation regression tests. They have not been executed. Subject request tokens and activity pagination are invalidated on route change, and stale mutation receipts cannot replace newer revisions. Confirm these behaviors in final browser acceptance.

## Phase III checkpoint — design system

Centralized the exact legacy palette, semantic colors, spacing/radii, typography and elevation. The original stylesheet is replaced by ordered feature and compatibility segments; public asset URLs and CSP remain unchanged. Added shared action and feedback primitives, initial CSS Modules and a paired JS/CSS build. See [design-system.md](design-system.md) for design rules and pending acceptance. Browser parity and removal of the compatibility cascade are not yet verified.

## Phase IV checkpoint — application and component decomposition

- `react-app.jsx` is a bootstrap; `app/App.jsx` owns application composition, `WorkspaceRoutes.jsx` and `WorkspaceEditors.jsx` compose screens and dialogs.
- Screens live in `pages/`; reusable task and record tables in `widgets/record-views/`; task presentation and tree grouping in `entities/`; task and record editor flows in `features/`.
- Weekly cards, day lanes, study items, task draft cache, editor options and task tree logic are independent modules. The old flat JSX entries have been removed; DOM fixtures import the actual components. The three feature stylesheets now live beside their owning components, with cascade order unchanged.
- Section operations moved out of App without changing the existing request protocol. The shared record data model and backend are unchanged.
- Added four model regression tests for section inheritance, orphan/cyclic task visibility, child defaults and study grouping. Full formatting, CSS scoping, TypeScript expansion, production build and test execution remain pending. No deployment performed.

## Phase V checkpoint — server and delivery infrastructure

- Stable store dispatcher delegates to application, domain and persistence modules.
- Artifact validation checks migration parity and exact packaged content before all runtime checks. Existing D1 migration files and Telegram code are unchanged.
- Added active React browser acceptance and a local-only fixture runner. Screenshots/logs contain only synthetic data.
- GitHub Actions validates locked dependencies, tests, build, runtime, browser and quality on main/PR or manual dispatch. The refactor branch does not trigger a push run yet. The quality job intentionally fails until the pending tooling dependencies are installed and committed.
- No test or build execution in this checkpoint. Final acceptance must install the quality tools on Node 24, commit the lockfile, format, resolve lint/typecheck findings, run the consolidated suite, review browser output and verify the actual Sites deployment packaging contract.
