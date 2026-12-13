# Private attachments

Migration 0007 adds metadata to the existing D1. No hosted resources have been created. The official OpenAI Sites skill, Storage / Bindings (references/storage.md), documents logical D1 and R2 bindings in .openai/hosting.json and server-side R2 access. The existing D1 binding stays TELEGRAM_COORDINATOR. R2 stays null. LIFEOS_ATTACHMENTS is wired only in isolated tests. Enabling hosted storage requires separate owner authorization and hosted acceptance.

## Data flow

- Tasks, projects, areas and journal entries support files after the record is saved. The web schema advertises the feature only with a bucket binding. Each same-origin POST passes the existing owner, feature, client header and audit checks. MCP has no file commands. No public object URL is created.
- The upload sends a bounded URL-encoded metadata header and a raw octet stream. The Worker validates the record revision, file name, declared MIME syntax and 1 byte to 4 MiB limit. It reserves a unique key and pending file ID in D1. The declared MIME has no rendering authority.
- The Worker checks length and SHA-256 before a conditional R2 PUT. The object key contains only the generated ID. A collision requires verified readback. The publication update checks the original owner revision and live status again. Pending rows are invisible to readers. A lost response can be replayed with the original metadata, bytes and mutation key. The UI retains the retry in memory during navigation, including the File handle. A full reload loses this handle. Check the list before another upload.
- Listing uses an ID cursor and 100-row pages. Downloads recheck the record, ownership link, ready state, length and digest. HTML and SVG are delivered as sandboxed, private, non-sniffable binary downloads. Files remain untrusted. Archiving a record hides access to its files until restoration.
- Removal checks the file revision, persists a deletion claim and hides the file before R2 deletion. A retry finishes the same claim. Tombstones retain identity. The bounded maintenance function collectExpiredAttachments reclaims up to 25 pending or deleting rows older than 24 hours. It has no scheduled production invocation. A late object arriving after cleanup requires a separate tombstone-to-object reconciliation pass.

## Remaining work

Each attachment currently has one owning record. For shared files add a file-to-record join with unique pairs, authorize each link and delete only after the last unlink and a retention interval. No content-addressed cross-record access. Before enabling hosted writes, implement backup and restore checks for D1 plus an immutable object manifest, reconciliation for stale and missing objects, transfer limits and a retention policy. Export Markdown and a manifest alongside ID-based files, never using display names as paths.

Local tests use Miniflare workerd with D1 and R2. Run node --test lifeos/attachment-*.test.mjs and python scripts/run-browser-tests.py --attachments-only. Browser tests use an isolated synthetic owner and a local bucket.

## Cross-record browser acceptance

The existing attachment panel is exercised in actual task inspectors, project and area editors, and Markdown documents. The local browser suite checks upload, exact retry after a lost response and inspector closure, verified download after reload, removal, and unchanged owner revisions. File mutations are disabled while the owning editor is saving or has an unresolved change; an uncertain attachment operation retains its original bytes and mutation key. These checks do not enable hosted R2.

## Lifecycle and failure contracts

The attachment mutation registry belongs to the tab, not a component. Its states are idle, sending, unknown, rejected and confirmed. Confirmation requires a valid server receipt, not the disappearance of a Retry button. The file list independently moves through waiting, loading, ready and error; a response from an earlier mutation, cursor or retry cannot become the current list. An uncertain operation blocks new writes for that record, keeps the exact request and File handle in memory, and can be retried after closing and reopening the editor. The existing interrupted-mutation warning stores only the operation identity on reload, never the bytes. On reload, check Activity and the current file list before submitting another upload.

The local HTTP fixture can discard the first successful upload or removal receipt after the real Worker has committed it. It observes native request metadata and the SHA-256 of the body, without browser request interception, File reconstruction, or production fault hooks. Browser acceptance waits for explicit confirmed and ready states and asserts identical replay metadata and bytes, one committed object, and the original receipt identity. Each engine/entity runs in a separate page; failure reports identify each case and preserve diagnostics. The attachment-specific browser step runs before the broader browser suites. No production transport or storage binding is modified by this fixture.
