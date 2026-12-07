# Architecture refactor

Baseline: `8f333a4c0360e0431c07c9033c3aeecf48e6cbff`.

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
