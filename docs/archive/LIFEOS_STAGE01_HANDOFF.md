# LifeOS — Stage 01 / Core — Work integration handoff

**Role: integration only.** All source changes are authored in the attached package. Do not design new features, regenerate the app, change data contracts, or rewrite business logic. If the code needs changes, return exact diagnostics to the coding session.

## 0. Baseline gate (required)

Candidate base: supplied `personal-telegram-mcp-v1.2.0-integrated-source.zip` (ZIP comment identifies source commit `da0d5dce7ee8656856c4bc668e53aaaf2b09c4d2`; not proof of deployed revision). Expected Telegram build `telegram-mcp-1.2.0-universal-attachments`; LifeOS build `lifeos-core-0.1.0-stage01`.

Use the Stage 00 report/snapshot if available. The coding session has not received a separately verified production snapshot or actual D1 migration history. If Stage 00 is incomplete, perform the remaining read-only verification first. Do not replace newer production code with this candidate. Confirm actual Site identity, existing plugin identity, owner-private scope, current source/build/manifest, and applied `0001_coordinator`, `0002_access_policy`; confirm that `0003` slot/tag and `lifeos_*` names are free. Compare with `LIFEOS_STAGE01_MANIFEST.json` (baseline SHA-256 per modified file and complete baseline inventory). A differing integration-critical source/manifest, migration history, or dependency lock is a blocker: report precise diff, do not improvise. Preserve any unrelated current changes if safely non-conflicting. No credentials/session values in handoff or logs.

## 1. Integrate exact files

Use `LIFEOS_STAGE01_MANIFEST.json` for the added/replaced paths and hashes. Copy only those paths (plus the new Stage 01 docs/evidence); the other source files are reference copies, not instructions to overwrite production. The only modified entry is `worker/entry.js`: it wraps the existing Telegram worker with `withLifeOS` and intercepts only `/api/lifeos/v1`. Keep `.openai/hosting.json`, existing D1 resource and binding `TELEGRAM_COORDINATOR`, the 13 Telegram MCP tools, PDF provider/flags and existing owner check unchanged. No new Site, DB, plugin or external service. No network or Telegram session access is needed for LifeOS tests.

`LIFEOS_ENABLED` is a new non-secret feature flag; absence or any value except string `1` disables LifeOS routes. Use the existing Site environment configuration mechanism. Do not enable on production until owner approval and all gates. No changes to Telegram mode/generation/policy or credentials. Existing Telegram application version/build ID intentionally unchanged; separate LifeOS status provides release identity.

## 2. Canonical verification on synthetic environment

Use Node 24 (original package requirement), clean checkout, network/cache available for npm, exact lockfile. Do not install other versions or update dependencies. Execute:

```sh
npm ci --ignore-scripts
npm test
TELEGRAM_ENABLE_PDF=1 npm run build
TELEGRAM_ENABLE_PDF=1 npm run test:runtime
TELEGRAM_ENABLE_PDF=1 npm run validate
npm run test:lifeos:runtime
```

Preserve the actual published PDF flag; if baseline used a different setting, report and reconcile rather than silently disabling PDF. Tests use synthetic data, owner and in-memory DB only, no real Telegram session. `npm test` includes all 14 LifeOS cases. New `scripts/lifeos-runtime-test.mjs` verifies actual workerd/D1 migration, unchanged Telegram rows, owner/CSRF checks, CRUD/idempotency/revision conflict/history and unchanged 13 MCP tools. Report actual command results and logs, artifact hashes and runtime versions. Do not claim a canonical build if any required gate failed. Verify bundle within Site limits and no extra file resource/credentials. If a test fails, return exact command, error and relevant source diff; do not rewrite code.

## 3. Production change gate

Only after successful canonical verification and explicit owner approval:

- Keep a restorable copy of the exact prior release/build and known-good deployment/configuration; confirm existing D1 recovery/backup mechanism. No raw Telegram policy/session dump into chat; do not duplicate user data elsewhere. Use authorized platform backups, if available.
- Confirm existing `telegram_gate`/`telegram_access_state` preservation and migration history. Apply exactly the additive `0003_lifeos_core` using the existing migration pipeline (the `migrations/` and `drizzle/` copies are equivalent; do not execute both independently). Do not apply 0001/0002 again. Do not reset lease, change policy or drop tables. If migration fails or unexpectedly exists, stop; do not silently repair with ad hoc SQL.
- Publish only to the same private Site with flag off initially. Verify existing Telegram `ping`, `runtime_info`, `telegram_status`, `telegram_capabilities` and catalog (read-only diagnostics, sequential, no live messages). No changes to plugin registration in this phase. Old MCP must continue to work. A production check must not use a spoofed owner identity. Distinguish actual owner browser session and synthetic test.
- Owner approves the new sensitive-data scope (the original ingress risk was accepted for Telegram, not automatically for all LifeOS records). Confirm owner-private mode, no unauthorized LifeOS data access, no caching, no external CORS; do not reopen earlier hypothetical Telegram ingress investigations. Turn `LIFEOS_ENABLED=1` only after approval. Verify owner same-origin `POST /api/lifeos/v1/status` returns the exact LifeOS build ID and ready=true. Use browser UI/automation in existing authorized session; browser sets Origin/identity through real host. Test anonymous or alternate authorized account if available without changing sharing or credentials; never construct real identity header to simulate access in production. If host cannot support required authorization/configuration, stop and report.
- If owner permits production smoke writes, use only a clearly labeled synthetic record with unique mutation key, verify create/get/update/audit/history/archive (no personal data). Archived synthetic record and audit remain; note that explicitly. Otherwise do not write personal/synthetic records in production beyond health/audit calls. No data migration from Drive or Todoist now.

Rollback: disable LifeOS flag first. Restore prior exact worker deployment if needed; leave additive `lifeos_*` schema and any user records intact. Do not DROP tables or restore stale Telegram coordinator/policy state. If prior code cannot run with extra tables, stop and escalate. Preserve `0003` migration history; no destructive rollback script.

## 4. Return evidence

Deliver `STAGE_01_INTEGRATION_REPORT.md` with baseline snapshot/commit, changed path verification, exact runtime and test exit status, migration application evidence, build hash, existing Site/plugin identity unchanged, LifeOS status response, actual production enablement, rollback availability, any residual risks/blocked operations. Use `PASS`, `FAIL`, `BLOCKED`, `NOT_RUN` per check. Return actual integrated source archive without secrets, and list deviations. If anything is blocked, retain the previous working release; do not implement Stage 02 yet.

## 5. Next stage boundary

Stage 01 ends at an authenticated, audited LifeOS Core API in the existing Site. Stage 02 registers GPT-facing LifeOS tools on the existing MCP integration using `lifeos/service.mjs`; Work must not implement those tools. UI, Drive Markdown, external data collection, scheduled ChatGPT tasks and Todoist projection are later stages. No user data has been seeded by this package.
