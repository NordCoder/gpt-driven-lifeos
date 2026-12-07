# Deployment 1.1.1

Follow HANDOFF_TO_WORK.md. Existing project and D1 binding must be reused. Canonical build:

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run test:runtime
npm run validate
```

Node 24. Build writes `dist/server/index.js`, `mtcute.wasm`, `probe.wasm` and `dist/.openai/hosting.json`. Source includes both migration directories and Drizzle journal. Work must inspect actual D1 migration history and apply `0002_access_policy` only if no prior draft 0002 exists. If it does, reconcile into a new migration preserving deny rules; do not silently replace schema or policy. Existing 0001 and coordinator row remain unchanged. Preserve binding, project ID, plugin registration and secrets. Verify runtime with D1 before publication.

The separately supplied deployment candidate uses a deterministic offline relink of the prior archive's byte-pinned dependency region and two WASM modules, with all current first-party modules freshly linked. It is not the canonical esbuild output. To reproduce offline: extract `personal-telegram-mcp-v1.1-deployment(1).zip` to a separate directory, run `node scripts/relink-offline.mjs /path/to/extracted/dist /path/to/new/dist`; use the directory containing `server` and `.openai` as input. `node scripts/offline-tests.mjs /path/to/new/dist/server` runs the offline tests (Node 22+ with node:sqlite). No need to use the offline relinker in normal deployment. Do not deploy the candidate unvalidated.

## Rollback

Before rolling back, pause MCP, stop all active clients, confirm closed connection or revoke the session, set diagnostic mode and remove/disable session, clear old static allowlist, verify deny-all. Do not revert to old code with a usable session and stale static rules. Preserve new policy row; do not drop data. If a stale release can still serve calls, use the existing safe generation fencing procedure only after closure/revocation. Re-enable only after a compatible deployment has passed tests. No automatic lease TTL or blind reset.
