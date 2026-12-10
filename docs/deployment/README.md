# Deployment

Use the existing private Site, D1 binding, owner identity and plugin registration. Do not create additional resources or change real data as part of the refactor.

```sh
npm ci --ignore-scripts
TELEGRAM_ENABLE_PDF=1 npm run build
```

Node.js 24. Build produces `dist/server/index.js`, WASM files, hosting configuration and migration history in `dist/.openai/drizzle/`. Generate before packaging. The repository no longer ships prebuilt dist. Run all root README verification commands before publication.

Inspect actual deployment baseline, D1 migration history, flags and rollback procedure before deployment. Never reapply existing migrations or reset Telegram coordination blindly. Preserve security boundaries and read-only Telegram behavior.

Historical security, deployment and rollback details are retained in [archive](../archive/); reconcile with the actual current Site. Publication requires explicit owner authorization.

## Artifact acceptance

```sh
export TELEGRAM_ENABLE_PDF=1
npm run build
npm run validate
```

Validation checks the exact artifact file list, migration journal and fixture SQL parity, migration and hosting file copies, WASM validity, UI asset freshness, and the four isolated Worker runtime suites. CI additionally runs unit/integration and browser suites before uploading a deployment artifact. Hidden `.openai` files must remain included when packaging. CI never deploys to Sites or requests secrets.

## Task title migration (0006)

Apply only once, as a single atomic migration with foreign-key enforcement enabled and LifeOS writes paused. It copies `lifeos_records` and `lifeos_changes` to replacement tables before dropping the old tables, recreates every record index, and preserves IDs, revision history, audit rows, and mutation receipts. Back up the existing database and rehearse on a copy; verify table counts, exact snapshots, `PRAGMA foreign_key_check`, and the Telegram tables before enabling writes. Do not run individual migration statements manually against production. A rollback to the old schema after accepting long titles requires a deliberate data-preserving rollback plan; do not truncate user titles or drop history.

Task titles no longer have a 300-character limit. The 32768-byte JSON-encoded title budget keeps full before/after history within the existing page limit; Web and MCP request size limits still apply. Other record kinds retain their existing title constraint.
