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

## Background reminders

Migration `0009_lifeos_reminders` adds device subscriptions, a single scheduler status row and an index for scheduled tasks to the existing D1. Compare applied migrations before an authorized rollout. Local notification mode is the default. It requires the user to opt in and the app to stay running.

Background Web Push also requires the existing private Site to support a trusted periodic invocation of the Worker’s `scheduled` handler and outbound HTTPS to the enrolled push provider. This repository does not provision a timer. Verify that capability and a one-minute schedule on the existing infrastructure before enabling background delivery. If unavailable, keep the flag unset. The linked automation described by Sites runs a task prompt. It does not configure a Worker cron trigger. HTTP and MCP callers cannot invoke the timer.

Check the first scheduled invocation before enrolling devices. The Worker records its last tick in D1, bound to the owner and the VAPID public key. If the last tick is missing or older than three minutes, the web API withholds the public key and rejects new subscriptions. Existing devices can still revoke their subscriptions during an outage. A recent tick proves timer execution only. Test provider delivery separately.

Keep `LIFEOS_VAPID_JWK` in the secret store as a private P-256 signing JWK and configure `LIFEOS_VAPID_SUBJECT` with an operator mailto URI. Set `LIFEOS_PUSH_ENABLED=1` only with the prerequisites verified. Leave the existing identity, ingress and UI guards in place. Unset the flag to stop dispatch. Devices previously using push should disable notifications and enable them again to switch to local mode.

For [iOS 16.4 or newer](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), install the app on the Home Screen, open it there, enable notifications in Reminders and grant permission. On an authorized test deployment verify one timed alert with the app closed, tapping it, rescheduling, completing, and revoking the subscription. Confirm no task text on the lock screen. See [reminder semantics and failure modes](../development/reminders.md).

### Note folder privacy

Apply `0010_lifeos_folder_locks` to the existing D1 before rolling out the web guard. It adds an independent table with no content migration. Keep the guard and table together. A rollback to a version without the guard makes folder contents visible to the web owner.

A password protects the web view and API of a logical folder and its descendants within one note space. The folder name remains visible. Unlocking authorizes one tab at a time. Lock explicitly or reload to end access in that tab. Unlock before removing the password. Remove protection before moving or renaming the folder itself. Nested passwords are disabled. The trusted owner retains normal MCP access, including moves out of the protected path. This feature does not encrypt records or revoke copies already delivered to other clients.

The browser uses [PBKDF2-HMAC-SHA256](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) with 600,000 iterations and a random salt. D1 stores a second verifier and the digest of a random in-memory tab key. Never log request bodies, proofs or session headers. There is no password reset. Test with synthetic notes, verify direct links, search, attachments and activity while locked, then confirm owner MCP access and the unlock, reload and removal flows.

## Versioned Markdown (0011)

1. Obtain owner authorization and pass runtime acceptance. Confirm the existing private D1 is at 0010. Pause writes, including scheduled writers. Keep the old worker out of service during cutover. Export a consistent trusted snapshot into private storage outside the checkout. Retain the original export with its restore point. If using a SQL export, restore it into an isolated SQLite file first.
2. Run `node scripts/rehearse-note-migration.mjs /private/pre0011.sqlite /private/backup.sqlite` with Node 24 and a new destination. Keep the backup private. This opens the source read-only, creates an exclusive backup, restores it into scratch storage, applies 0011 in a transaction and compares active and archived IDs, metadata, links, revisions and SHA-256 of each body across current and historical snapshots. It checks SQLite integrity and foreign keys. Only counts and success are reported. Stop on any failure. A synthetic fixture run does not verify a production backup.
3. Apply the packaged 0011 once as one atomic migration on the existing D1. Activate the matching worker before enabling access. Verify counts, locked folder behavior, a historical read and current hashes against the verified snapshot. Check a representative large document with the [Notes protocol](../development/notes.md). Keep writes paused until these checks pass. Never combine previously split documents automatically.
4. If cutover fails, restore the verified pre-0011 database and matching worker together before resuming writes. A worker-only downgrade is unsafe. After new writes, preserve the newer database and reconcile post-cutover changes before any rollback.
