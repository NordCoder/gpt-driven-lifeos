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
