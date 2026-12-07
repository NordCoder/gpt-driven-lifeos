# Architecture — 1.1.1

The existing Site and plugin are retained. The owner browser and MCP data plane share the server-side identity check but expose different capabilities. Both live catalog reading and MCP queries use the same D1 coordinator and session lifecycle, with no background connection. Administration mutates D1 only, never Telegram.

## Policy storage

`0002_access_policy` adds `telegram_access_state`, a single row containing `initialized`, `revision`, JSON `document`, and `updated_at`. The document contains mode, enabled flag, bound Telegram account ID, category rules and canonical per-peer allow/deny decisions. No title, access hash, messages, credentials, or catalog is persisted. `inherit` removes a decision. A single conditional UPDATE commits all fields and revision atomically; conflict changes zero rows. A single primary D1 SELECT supplies the whole snapshot. This intentionally replaces the draft multi-table design. The existing `telegram_gate` and generation semantics remain unchanged.

Initial state is uninitialized and paused. One-time import of the validated legacy allowlist preserves explicit allows but does not enable reading. An enabled policy is bound to the session account; a mismatch fails closed. No recurring legacy import. Up to 5000 explicit rules, 500 changes in one bulk request, 64 KiB admin request body, 512 KiB stored JSON.

## Effective access, highest precedence first

1. Uninitialized or paused: deny all MCP reads. Unsupported, protected or unknown peers: deny.
2. Explicit deny, known denied predecessor of a migrated group: deny. Unknown supergroup migration with unresolved denied predecessor requires review (explicit approval for the new group, unless a known predecessor is denied).
3. Explicit allow: allow, overriding category defaults.
4. Allowlist: deny all remaining peers.
5. Denylist: archived deny or type deny blocks inherited access; otherwise allow. Category allow never overrides a type deny for an inherited peer. Categories matter for inherited access in denylist, not as implicit permissions in allowlist.

Catalog: fresh `messages.getDialogs` for folders 0 and 1, with pinned-aware pagination and checked peer/offset metadata; max 12 catalog RPCs and 1200 entries. Attached top messages are used only for pagination and discarded. Peer discovery is independent of permission records. No persistent catalog or cross-isolate cache. `user:` includes bots; `saved:` represents self. IDs are decimal strings, checked safe integers (Telegram TL int53), not rounded arbitrary int64 values; access hashes retain signed 64-bit Long representation. Missing denied basic-group predecessors are checked with `messages.getChats`; inability to establish migration identity conservatively restricts inherited access.

## Read path

Validate request, acquire global D1 lease, verify current policy/session account, resolve live peers, enforce effective permission for every operation, enforce application RPC allowlist + argument checks. Non-channel exact-message lookup is peer-anchored. Output ownership and protection are checked. Do not fetch a linked discussion peer implicitly. Before delivery, re-read policy on the primary; changed revision or failed check discards buffered data. Connection uncertainty retains the lease. Already returned content cannot be recalled; a tiny race between last check and delivery is not eliminated.

Admin reads public catalog metadata only; names are escaped and handled as untrusted text. Local search/filtering makes no Telegram request. Admin policy edits are optimistic CAS, do not require Telegram connection, and have explicit confirmation for expansions. No admin mutation is exposed as an MCP tool.

## v1.2 attachment extension (current)
`attachments/media.mjs` discovers direct media and resolves branded, server-only file locations from a freshly fetched source message. `attachments/api.mjs` owns authorization, D1 lifecycle, bounded download and post-close extraction. `mtproto/file-transfer.mjs` is a private transport handoff: same DC uses the existing socket; another DC uses scoped export and confirmed close before creating a fresh child handle. `attachments/extract.mjs`, `zip.mjs`, `xml.mjs` implement bounded offline Office/text extraction; PDF provider is a canonical optional dependency selected by a build alias. Native content is associated with the result using a WeakMap, added by `service/transport.mjs` to MCP content only, never duplicated as plain text or structured JSON. No new D1 schema or persisted files. See current HANDOFF_TO_WORK.md and LIMITATIONS.md; older sections describe v1.1 baseline.
