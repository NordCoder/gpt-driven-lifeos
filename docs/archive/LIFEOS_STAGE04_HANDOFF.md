# LifeOS Stage 04 — Personal Workspace / integration handoff

Work integrates prepared code only. No independent implementation, no new Site/plugin/database, no changes to Telegram policy, credentials, lease or identity.

## Baseline and integration

- Base `lifeos-stage03-ui-source.zip`. No production snapshot or actual Stage 00–03 reports have been supplied to coding ChatGPT. Reconcile actual deployed source and hashes with `LIFEOS_STAGE04_MANIFEST.json`. Stage 01 migration 0003 and Stage 02/03 acceptance are prerequisites; if absent integrate them in order using previous handoffs. Never blindly replace conflicting production files. Keep prior accepted deployment for rollback.
- Apply only changed/added source and tests/docs per manifest. Preserve Site ID, private access, existing `TELEGRAM_COORDINATOR` D1, installed plugin identity, secrets, actual production PDF build flag, dependency lock, Telegram code and routes. No new SQL migrations; do not rerun 0001–0003. No new package, dependency, service or flag. All 23 tool names and 18 kinds remain. Refresh existing catalog because `lifeos_list` now exposes two new optional filters. `LIFEOS_ENABLED`, `LIFEOS_MCP_ENABLED`, `LIFEOS_UI_ENABLED` keep prior meaning.
- UI assets are embedded. `scripts/generate-lifeos-assets.mjs` now includes presets module. Do not deploy test fixtures or synthetic identity injection. New code does not seed any records; no automatic reads of Telegram messages or imports. No new scheduled automation at this stage.

## Canonical acceptance

Node >=24, exact existing production dependency lock and PDF flag; no actual Telegram session in tests. Run and retain logs/exit codes:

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

Use actual accepted PDF setting, not an arbitrary stub. Updated UI runtime test covers exact plan filters and saving all nine preset layouts in real isolated workerd/D1. In Chromium run `node scripts/lifeos-ui-browser-fixture.mjs --workspace`, then `python scripts/lifeos-workspace-browser-smoke.py <printed loopback URL>`. Separately restart fixture without `--workspace` and run `python scripts/lifeos-ui-browser-smoke.py <printed URL>`. Direct browser navigation preferred; `--bridge` only if blocked, not equivalent to actual origin/CSP/module acceptance. Local source tests already used SQLite and bridge; canonical workerd and deployment unverified.

## Actual Site acceptance after owner approval

1. Publish same private Site with UI flag off if staging requires. Verify Telegram diagnostics sequentially (no messages), lifeos_status build 0.4.0 and tool catalog still 23 tools. Ensure original Telegram permission/lease state unchanged, no new D1 migration or data reset.
2. Enable UI and verify authenticated owner shell `/lifeos`, CSS, app/config/presets modules, CSP/no-store, non-owner/anonymous refusal through legitimate access paths. Do not weaken authorization if actual asset identity is missing.
3. Check all nine sections exist. Loading sections does not create LifeOS records. With owner-approved synthetic data only: create a Task, another unselected Task, DailyPlan today, WeeklyPlan Monday; verify plan membership vs due date and checkbox updates, edit plan selection; verify date-relative views and separate archived task behavior. Create expense in RUB and another in EUR through UI (major units), verify exact integer API values and no mixed currency totals. Create an empty Collection using the Study preset, add synthetic subject with points/max, select collection explicitly, save page, verify readback via MCP and layout editing. Check diary/review/routine/inbox, responsive 390px, light/dark theme. Archive synthetic page/rows/collections/plans/tasks/other entries after tests; report IDs, no hard delete. Do not add real study records yet.
4. Check fresh ChatGPT can read schema and use plan_date/plan_id. Test MCP/UI changes reflected after refresh, audits/history, no blind retry. Confirm existing plugin identity preserved. If catalog or access differs, report precise blocker instead of redesigning.

## Rollback and deliverables

Disable UI flag if needed; revert to exact Stage 03 release with owner approval. Saved pages using Stage 04 plan_scope/relative filters may not validate/render correctly in older UI; disable MCP/edits until reconciled if rolling back. Keep records and all D1 tables; no destructive migration or Telegram policy change. Report all deviations, baseline/merged hashes, test commands, build IDs, actual flags, real Site access/module observations, synthetic test IDs/cleanup, rollback availability. Return `STAGE_04_INTEGRATION_REPORT.md` and integrated source ZIP without secrets. Do not implement Stage 05 or change architecture.
