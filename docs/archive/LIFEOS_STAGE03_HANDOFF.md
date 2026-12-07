# LifeOS Stage 03 — UI Framework / integration handoff

Work: integration only. No new business logic, no new Site/plugin/database, no changes to Telegram policy, credentials, lease or identity. Return diagnostics to author if code needs correction.

## Baseline and integration

- Baseline: `lifeos-stage02-mcp-source.zip`. Stage 00/01/02 actual production reports have not been supplied to coding ChatGPT. Reconcile actual deployed source with the SHA-256 manifest `LIFEOS_STAGE03_MANIFEST.json`. Stage 01 migration 0003 and Stage 02 acceptance are prerequisites; if not integrated, integrate them separately in order. Never overwrite conflicting actual changes. Retain prior working deployment and confirm rollback.
- Apply only changed/added files from Stage 03 manifest. Existing Site ID and private access, D1 binding `TELEGRAM_COORDINATOR`, installed plugin, secrets, original build flags and dependency lock remain unchanged. No new migration; never rerun 0001–0003. New WorkspacePage kind fits current SQL schema. Keep Telegram code and routes byte-identical wherever possible.
- `worker/entry.js` adds outer `withLifeOSUI` wrapper, routing only `/lifeos` and `/lifeos/...`; existing routes preserved. UI assets are embedded at build; `scripts/generate-lifeos-assets.mjs` regenerates from original UI sources, `--check` verifies exact generated content. No extra dependency. Do not copy fixture server into deployment or expose test-only identity injection.
- Keep `LIFEOS_UI_ENABLED=0` or unset until verification. `LIFEOS_ENABLED` and `LIFEOS_MCP_ENABLED` as in prior stages. All 23 MCP tool names unchanged, schema now 18 kinds. Refresh installed plugin catalog if needed; no reinstall by default.

## Canonical acceptance

Node >=24, exact lock and actual production PDF flag. No real Telegram session in runtime tests. Execute and retain logs/exit codes:

```sh
npm ci --ignore-scripts
npm test
npm run test:lifeos:ui:assets
TELEGRAM_ENABLE_PDF=1 npm run build
TELEGRAM_ENABLE_PDF=1 npm run test:runtime
TELEGRAM_ENABLE_PDF=1 npm run validate
npm run test:lifeos:runtime
npm run test:lifeos:mcp:runtime
npm run test:lifeos:ui:runtime
```

Use actual accepted PDF build setting; do not silently disable extraction. UI test requires canonical bundled Worker + isolated synthetic workerd/D1. In optional Chromium environment launch `node scripts/lifeos-ui-browser-fixture.mjs`, then `python scripts/lifeos-ui-browser-smoke.py <printed loopback URL>` (direct navigation preferred; `--bridge` only if blocked, not equivalent to actual origin/CSP/module acceptance). Local tests previously run via SQLite adapter and offline bridge only. Confirm all 13 Telegram tool names and no changed Telegram tables/rows. Report real blockers; do not claim workerd tested based on local adapter.

## Site activation

After canonical tests pass and owner approves, publish same private Site with UI flag off first. Verify Telegram diagnostics sequentially (no messages), Core and MCP status and 23 tool names. Enable UI flag. Open actual authenticated owner browser `/lifeos`, verify exact shell, CSS and both JS modules load from same origin with working auth/CSP and no external network. Verify non-owner/unauthenticated access refusal through legitimate provider paths, no public sharing, no owner header forging. If actual asset requests lack authenticated identity, stop and return precise diagnostics; do not weaken authorization. Existing Telegram root/admin remains usable. In fresh ChatGPT call lifeos_schema and verify WorkspacePage available, then with explicit synthetic-data approval create a Collection, rows, Task, WorkspacePage with table/chart/calendar; verify rendered UI, update same page and row from UI, read back via MCP and check history/audit, revision conflict and idempotency. Verify responsive at 390px, dark theme and usable controls. Check partial data messages. Archive test page/rows/collection/tasks in order, never hard-delete. No actual personal seed data or migration at this stage. No scheduled tasks.

## Rollback

Disable UI flag first. If rolling Worker back below Stage 03, also disable MCP and pause LifeOS changes until reconciled: prior schemas cannot safely operate on WorkspacePage, but data should remain intact. Do not drop tables or revert Telegram D1 or permissions. Roll back to exact prior deployment only with owner approval. Do not change plugin identity.

## Deliverables

Return `STAGE_03_INTEGRATION_REPORT.md` with actual baseline and merged source hashes, canonical commands/exits, actual build ID, UI flag, real asset/CSP/owner/MCP observations, screenshots with synthetic data if useful, synthetic IDs and archival status, prior release rollback availability, all deviations and blockers. Return integrated source ZIP without secret values or live user data. Do not implement Stage 04.
