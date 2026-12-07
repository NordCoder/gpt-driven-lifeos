# Personal Telegram MCP 1.2.0 — Universal Attachment Access

Integrated upgrade of existing v1.1.1 private Sites application. Chat access remains owner-managed; no new storage resources or file-type controls. Adds native attachment metadata to messages and two owner-authorized MCP tools: `telegram_attachment`, `telegram_media_probe` (synthetic compatibility test). Existing eleven tools unchanged in name.

**Source candidate, not cloud-accepted release.** 77 local offline tests passed. Native image/file host support and live cross-DC file transport are unverified. Local source build is pinned to old dependencies; optional PDF engine requires exact dependency installation and test in Node 24. See HANDOFF_TO_WORK.md before deployment, MCP_API.md for contracts, TEST_REPORT.md for evidence and LIMITATIONS.md for remaining limitations. Use the actual currently deployed source when merging; preserve D1/session/owner/policy configuration.

Canonical build baseline: `npm ci --ignore-scripts`, `npm test`, `npm run build`, `npm run test:runtime`, `npm run validate`. PDF-enabled production build steps in HANDOFF_TO_WORK.md. Offline candidate is NOT a production substitute. No new secrets/migration. Existing app uses private Site, owner identity, D1 exclusive lease, memory-only Telegram data, strict read-only application RPC.

## LifeOS Stage 03

Private UI at `/lifeos`, gated by `LIFEOS_UI_ENABLED=1` plus Core enabled. 18 record kinds including WorkspacePage; same 23 tool catalog. See `LIFEOS_STAGE03_UI_CONTRACT.md`, `LIFEOS_STAGE03_HANDOFF.md`, `LIFEOS_STAGE03_TEST_REPORT.md`. Source candidate only, verify actual deployed baseline first.

## LifeOS Stage 04 — Personal Workspace

Nine data-only presets (Today, Week, Projects, Routines, Study, Finance, Journal, Reviews, Inbox) at `/lifeos`, saveable as ordinary WorkspacePage records. Study uses any explicitly selected collection; no seed data. Exact plan lookup/membership filters added to list, date-relative view filters and currency-aware manual input/display. No migration, dependency or new tool name. See LIFEOS_STAGE04_WORKSPACE_CONTRACT.md and LIFEOS_STAGE04_HANDOFF.md for details. Candidate only, no deployment confirmation.

## LifeOS Stage 05 — Context & Integrations

22 kinds, same ten LifeOS and thirteen Telegram tools. Additive deterministic external identities and operation/checkpoint records using existing D1 tables. New `/lifeos#integrations` preset. Google Drive is file/Markdown authority; external calls remain entirely on ChatGPT's connected tools. No independent sync process or new migration. See `LIFEOS_STAGE05_INTEGRATION_CONTRACT.md`, `LIFEOS_STAGE05_HANDOFF.md`, `lifeos/playbooks/`, `lifeos/context-templates/`. Candidate only; actual provider and deployment acceptance remains required.

## LifeOS Stage 06 — Automation & Release candidate

23 record kinds, 23 MCP tools, 11 saveable presets. `AutomationRun` records deterministic per-slot claims and factual terminal results; routine Tasks can have immutable `routine_id` + `routine_date` identity. `/lifeos#automations` is a run-history view, not a scheduler. `lifeos/playbooks/AUTOMATION_PLAYBOOK.md` and `LIFEOS_STAGE06_AUTOMATION_SETUP.md` cover eight workflows and proposed schedule prompts. No new migration, dependency, service, flags or tool name. Deployment and actual ChatGPT/Dot/scheduled availability remain unverified. Read `LIFEOS_STAGE06_HANDOFF.md` for cumulative release/rollback gates, `LIFEOS_STAGE06_TEST_REPORT.md` for measured evidence. Do not activate automation or change external sources until owner approval.
