# LifeOS Stage 02 — MCP integration handoff for Work

Integration only. Use exact source in this package; do not rewrite business logic, design additional features, create a new Site/plugin/database, or change existing Telegram permissions, session or coordinator. Return precise diagnostics if a code fix is needed.

## 0. Baseline

Base is `lifeos-stage01-core-source.zip` supplied to coding ChatGPT. No separately verified Stage 00/01 production report has been received in the coding session. Before applying this package, reconcile actual current Site source with `LIFEOS_STAGE02_MANIFEST.json`. Stage 01 must pass its own acceptance and migration 0003 must already be applied exactly once (or perform Stage 01 separately per its handoff). Preserve actual newer nonconflicting changes. If integration-critical files differ, return diff and stop; no blind overwrite. Keep previous working release available. The stage-specific manifests identify exact files; unchanged files are reference copies. Do not transfer secret values or live Telegram data.

## 1. Integration

- Use the existing private Site, owner-only access, same installed plugin and D1 binding `TELEGRAM_COORDINATOR`. Preserve `.openai/hosting.json`, build flags (including the actual PDF provider), lockfile, all existing Telegram methods, admin routes, access policy, gate generation and owner identity.
- Copy only changed/added files in Stage 02 manifest. The existing MCP dispatch is factored into `service/mcp-router.mjs`; `service/transport.mjs` delegates after original setup/admin routes. The new `lifeos/mcp.mjs` maps tools directly onto Stage 01 service. No new SQL migrations; do NOT rerun 0001–0003. No new dependency or resource.
- New nonsecret flag `LIFEOS_MCP_ENABLED=0` or unset by default. `LIFEOS_ENABLED` remains as configured for Stage 01. Both must be string `1` for the ten tools to be advertised/callable. Owner authorization is enforced in service regardless of stale plugin schema.

## 2. Canonical verification

Use Node >=24, exact existing lockfile, no package upgrades, synthetic isolated test bindings and no real Telegram session. Run:

```sh
npm ci --ignore-scripts
npm test
TELEGRAM_ENABLE_PDF=1 npm run build
TELEGRAM_ENABLE_PDF=1 npm run test:runtime
TELEGRAM_ENABLE_PDF=1 npm run validate
npm run test:lifeos:runtime
npm run test:lifeos:mcp:runtime
```

Preserve actual current PDF build flag, verify actual dependency lock if baseline differs; don't silently turn off extraction. Capture exact exits, logs, build hash and bundle sizes. `test:lifeos:runtime` verifies Stage 01 web API and MCP disabled catalog (13) plus stale LifeOS call rejection. `test:lifeos:mcp:runtime` runs real canonical Worker through workerd/D1 with both flags enabled, verifies 23 tools, CRUD, dynamic object and JSON fallback, duplicate receipt, CAS, audit, cross-channel read, owner/Origin, native media envelope, unchanged Telegram D1 rows. No real Telegram session or network. If any gate fails, return exact errors; don't claim success from SQLite adapter results alone.

## 3. Deployment and plugin acceptance

Only after successful canonical checks and owner approval. Publish same Site with new MCP flag off initially. Verify existing Telegram diagnostics sequentially (ping/runtime_info/status/capabilities; no messages) and Stage 01 web status. Confirm owner approved LifeOS sensitive data scope at Stage 01; do not reopen earlier hypothetical ingress analysis or claim verification not performed. Enable MCP flag, verify actual tools/list in owner context, refresh tool catalog of the existing plugin (do not create a new one). If changing displayed plugin name to LifeOS is supported without replacing identity, owner may approve it; otherwise leave current display name, report. No permission expansion to Telegram. If host cannot refresh or requires user confirmation, report exact required owner action.

Test in a fresh ordinary ChatGPT session and Dot (Work alone is insufficient). Use actual plugin tools, not simulated HTTP. Verify `lifeos_status` reports `lifeos-mcp-0.2.0-stage02`, `lifeos_schema` has 17 kinds, existing Telegram tools remain available. Verify the tool schema can send arbitrary `data` keys; use the documented `data_json` alternative if necessary. Test read/write only with explicit owner authorization and clearly labeled synthetic collection + row + task, no personal data. Record exact returned IDs, revisions and mutation receipts. Verify cross-channel readback, duplicate replay, archive/restore and audit (`channel=mcp`). Archive synthetic test rows before their collection, archive test tasks at end. History/audit remain; no hard deletes. Test a bounded page/cursor with text fields if authorized, verify no host truncation before claiming. Confirm unauthenticated/wrong account denial only via actual provider paths if available; never spoof a real owner's identity. If legitimate MCP host presents incompatible headers or strips dynamic fields and fallback, stop and return diagnostics; don't bypass guard or reinterpret missing data as success. No scheduled tasks yet.

## 4. Rollback

Disable `LIFEOS_MCP_ENABLED` first, keep Core flag unchanged. Stale tool calls must return NOT_CONFIGURED and cannot mutate data. Refresh catalog if necessary. Restore prior exact worker deployment if needed; leave LifeOS rows/audit/schema intact. Never reset Telegram lease, policy, permissions or session to a stale snapshot. No destructive SQL rollback. Do not remove plugin just to refresh metadata.

## 5. Return

`STAGE_02_INTEGRATION_REPORT.md` with baseline source and manifest reconciliation, migration history verification, command exits, exact final build/deployment, current private Site/plugin identity unchanged, enabled flag status, actual 23-tool catalog, ChatGPT/Dot acceptance evidence, synthetic IDs and archival status, rollback availability, deviations and blockers (`PASS/FAIL/BLOCKED/NOT_RUN`). Return integrated source ZIP without secrets. Do not implement Stage 03 UI.
