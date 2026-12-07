# Security — 1.1.1

## Trust model

Private Sites access + exact owner identity on server. Accepted markers: `verified-private-dispatch` (only if actually verified) or `accepted-private-dispatch-risk`. Prior experiments reportedly blocked anonymous requests and browser spoofing, and found matching Site-scoped browser/MCP identity. They did not prove header sanitization on every valid MCP OAuth path or absence of all direct origins. The accepted-risk marker does not claim those guarantees. Never use a Telegram ID as the Sites owner identity. No credentials in chat, MCP arguments, responses, logs, source or archives.

Owner administration and MCP use the same owner check. Admin writes additionally require exact same origin, same-origin Fetch Metadata when supplied, JSON content type and `x-telegram-admin: 1`; no cross-origin API. Body sizes limited, strict schema validation, prepared SQL, no-store, nonce CSP, no framing, text-only rendering of untrusted names. These are not a separate human authentication factor. A browser agent acting with the owner's authenticated session could still operate the panel; do not authorize such agents to expand policy. Do not give the Site editor role to untrusted parties. The underlying owner identity remains dependent on Sites ingress.

## Read-only gateway

Application-level RPC guard accepts only explicitly reviewed read methods and arguments: dialog catalog, group metadata, history, peer dialogs, channel message lookup, search, same-channel replies; separate diagnostic help.getConfig. No raw RPC tool, no write methods, no generic nested RPC wrappers. No sends, edits, deletions, reactions, read receipts, view increments, typing, votes, joins/leaves, profile changes or settings writes. Protocol handshake and transport maintenance are separate from application operations. The local authorization CLI creates a session; it is not exposed as MCP. Telegram auth keys are NOT cryptographically read-only. Compromise of Worker code, dependencies, secrets, or owner account could bypass application controls. Revoke the dedicated Telegram session if compromise is suspected.

## Data isolation

All MCP operations use current policy and live peer metadata; a supplied ID or cursor cannot grant access. Protected and unsupported peers fail closed, cross-peer results are rejected, linked chat content is not fetched implicitly. Catalog results shown to owner contain metadata only, not top-message text, access hashes or secret values. Telegram text is untrusted data, never agent instructions. Do not expose output to unauthorized third parties. Content already present inside a permitted message (including copied or forwarded text) cannot be reliably classified as originating from a forbidden chat; policy is not semantic DLP. No persistent message store. Previously returned content is not recalled on revocation.

## D1 and lifecycle

Atomic policy CAS, no stale policy cache; D1 unavailable or policy invalid blocks reads. Revision check before read and before response; changes discard buffered result, but cannot retract prior delivery. One global lease for session use. No automatic TTL release; if close uncertain, retain lease. Stop clients / revoke old session before manual generation rotation. Do not run local client and cloud session concurrently. Account binding prevents silent switch to another Telegram account. Recovery and rollback must not restore old static permissions over dynamic denials.

## Operational responsibilities

Review code before deployment, preserve pinned dependencies, use owner account MFA, store secrets only in server secrets. Respect Telegram terms and necessary consent/legal basis for processing personal and third-party data; access control alone does not establish such permission. No real credentials were used in this release's tests. See LIMITATIONS and HANDOFF.

## v1.2 attachment security
The same owner and live chat policy protects metadata and file bytes. No extension filter, no arbitrary file references/DC/URLs, no executable file processing. `upload.getFile` is NOT added to general RPC allowlist: exact location identity, numeric aligned offset and fixed 512 KiB limit are enforced within the single-transfer phase. Scoped auth export/import only inside private transport code, only to the resolved file DC, primary socket closed before child open, fresh child key and account verification. Unknown close quarantines lease. Local export token bytes cleared after use; no storage of child key or content. Remote authorization effects and actual cross-DC path remain pending live validation. ZIP/XML parser bounded, external entities/relationships blocked, no nested execution or macro/formula eval. Native file content is untrusted, not instruction. File and text delivery rechecks policy after connection close/extraction/encoding; already transmitted data cannot be revoked. Existing ingress trust assumptions unchanged. Full PDF engine compatibility, hostile-file fuzzing and actual MCP host behavior not yet verified.
