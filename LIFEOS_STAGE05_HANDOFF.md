# LifeOS Stage 05 — Context & Integrations / integration handoff

Work integrates the supplied code only. No independent product implementation. Use the existing private Site, plugin and D1. No changes to Telegram policy, credentials, lease or identity.

## Baseline and integration

- Base archive `lifeos-stage04-workspace-source.zip`. No actual Stage 00–04 integration reports or production source snapshot received by the coding session. Reconcile actual deployed source and hashes with `LIFEOS_STAGE05_MANIFEST.json`. Stage 01 migration 0003 and successful Stage 02–04 integration are prerequisites. If absent, integrate stages in order with their own handoffs; no blind overwrite. Keep previous accepted deployment/rollback. Do not copy secret values or personal data into reports.
- Apply only changed/added files per manifest. Preserve Site ID, private access, existing `TELEGRAM_COORDINATOR` D1, installed plugin identity, secrets, actual production PDF flag/dependency lock, Telegram code and routes. No SQL migrations; do not rerun 0001–0003. New kinds use current lifeos_records/requests/changes tables. No dependencies, service, flags or new tool names. `lifeos_list` exposes seven exact additional filters; refresh catalog of the existing plugin. 23 tools, 22 kinds, build IDs `lifeos-core-0.5.0-stage05`, `lifeos-mcp-0.5.0-stage05`. UI adds `/lifeos#integrations` preset. No seed records, outbound connector code or schedules.
- Review `LIFEOS_STAGE05_INTEGRATION_CONTRACT.md`, `lifeos/playbooks/` and `lifeos/context-templates/`. Templates are draft files, not user-approved context. Do not upload empty placeholders, overwrite existing Drive files, change source permissions, configure automations or read live personal messages as part of this integration. Do not deploy test fixtures or synthetic identity injection.

## Canonical acceptance

Node >=24, exact accepted production dependency lock and PDF flag; no actual Telegram session in tests. Run and retain logs/exit codes:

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

Use the accepted production PDF configuration, not an arbitrary stub. Updated UI runtime test covers 22 kinds, ten presets, exact integration filters, deterministic identity conflicts under concurrency, durable intent claim/confirm, unchanged Telegram state. Browser fixtures (separate clean process for each):

```sh
node scripts/lifeos-ui-browser-fixture.mjs --integrations
# In separate terminal, use its printed URL:
python scripts/lifeos-integrations-browser-smoke.py <printed URL>
# Restart fixture with --workspace, run lifeos-workspace-browser-smoke.py.
# Restart fixture without flags, run lifeos-ui-browser-smoke.py.
```

Direct browser navigation preferred; `--bridge` only if blocked, not proof of actual Sites origin/CSP/module acceptance. Local code used real SQLite and test adapter, not canonical D1. Run actual bundled workerd acceptance before deployment. If source or host errors, return precise diagnostics; do not rewrite business logic.

## Owner-approved actual Site acceptance

1. Verify existing private Site, owner-only boundary, D1 and Telegram unchanged. Use sequential Telegram diagnostics only, no personal chats or credentials. Verify actual lifeos_status build 0.5.0 and tool catalog still 23 tools, 22 kinds, seven added exact filters; owner and non-owner behavior unchanged. Check `/lifeos#integrations`, all assets and CSP/no-store. Opening views must not seed records. Do not weaken existing authorization to make UI/assets work.
2. In an isolated synthetic D1 fixture (preferred) or specifically authorized synthetic records in actual Site, create ContextDocument with synthetic Drive ID, duplicate same identity with another mutation key (expect IDENTITY_CONFLICT), verify exact list and revision history. Create Task/approved DailyPlan, IntegrationOperation with stable plan+task intent; claim once, reject direct planned→confirmed, reject repeat/reset/archive unknown, verify confirmed only with observed ID/time, and ExternalReference projection link. Test partial/blocked checkpoint does not advance. Verify other UI sections still work. Do not dispatch external calls for synthetic operation records. To clean up unknown synthetic intent, only mark failed if test fixture establishes no remote call occurred; then archive exact test IDs in dependency-aware order; preserve history. No hard delete. Never simulate actual provider success in an operational integration record; mark all fixture records clearly synthetic.
3. Provider preflight: in user-authorized ChatGPT session discover actual Drive, Telegram, Gmail, Calendar, Todoist tools. Read only necessary metadata; no broad personal-data collection. Confirm actual fresh ChatGPT can use expanded schema and exact filters. Work can check access; Dot and scheduled availability will be tested in Stage 06. For each provider report available/unavailable, exact observed read capability, limitations and whether write/readback were tested. A tool catalog alone does not establish access to user's specific account or write permission.
4. Markdown: owner chooses exact private Drive folder and approved source files; verify raw .md read and current metadata. Actual connector raw upload/update requires supported file reference (not a local path), and owner authorization. If no approved files, leave registry empty. No old LifeOS migration. Do not change actual Markdown content without a separate user instruction. Test raw write round-trip only in explicitly authorized private disposable test object, then remove that test object if owner authorizes; otherwise report untested.
5. Todoist: owner identifies exact private destination project, no automatic creation. Only if explicitly authorized to perform a disposable end-to-end remote test, create a synthetic task selected in a synthetic approved daily plan for today, use supplied playbook: stable intent, fresh claim, one external call, exact ID/marker/date readback, verify completion and reconcile, then owner-approved cleanup of exact disposable copy. No unrelated tasks or project changes. Otherwise report provider write/readback untested. Do not import real tasks or schedule auto-publish. Calendar timed read only within approved window; no invites or writes. Telegram and Gmail remain read-only. Work must not run a real daily planning/import workflow during integration.

## Deliverables and rollback

Disable UI or MCP/Core with existing flags if needed; retain all records and previous build. Revert to exact Stage 04 source only after owner approval. Stage 04 does not understand new record kinds, so do not edit/archive new integration records via an older version; disable LifeOS writes until reconciled if rolling back. No D1 destructive migration or Telegram policy change. Report measured results, baseline/merged hashes, test commands, build IDs, actual flags, real Site evidence, synthetic IDs and cleanup, provider preflight, remaining permissions, rollback availability and unresolved failures. Return `STAGE_05_INTEGRATION_REPORT.md` and integrated source ZIP without secrets. Do not implement Stage 06 or schedule automations; no changes to architecture.
