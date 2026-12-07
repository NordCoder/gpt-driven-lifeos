# Current architecture

The existing Site Worker composes owner-authorized Telegram transport, LifeOS HTTP API and React UI through `worker/entry.js`.

LifeOS uses D1-backed records with a machine-readable schema, revision checks, stable mutation keys, audit history and soft archive. MCP and HTTP share the service boundary. React is the sole supported LifeOS frontend. The legacy imperative renderer is retired; React renders WorkspacePage records using the validated declarative contract. The existing MCP schema tool exposes an agent contract and read-only bounded preview. See [GPT workspace workflow](../development/gpt-workspace.md).

Telegram uses its independent read-only application RPC guard, dynamic owner policy and exclusive D1 session coordination. Preserve these invariants during frontend refactoring.

External provider calls are performed by ChatGPT connectors, not the Site. Operator playbooks remain in `lifeos/playbooks/`.

Architecture decisions: [decisions](../decisions/). Older technical records: [archive](../archive/).

## LifeOS server modules

The HTTP and MCP transports call `executeLifeOS` in `lifeos/service.mjs`, which retains authorization, request auditing and error mapping. `lifeos/store.mjs` is the stable operation dispatcher.

- `lifeos/application/`: record queries, record mutations, task tree mutations, subject note cleanup, audit/history/activity queries.
- `lifeos/domain/record-validation.mjs`: record relationships, section scope, publication and plan constraints.
- `lifeos/persistence/`: D1 binding and statements, row conversion, record reads, request audit, canonical identity hashing, pagination and mutation receipts.

The extraction preserves original transaction boundaries, SQL and mutation keys. It does not change D1 migrations or the Telegram security boundary. Do not mix future behavioral changes with structural moves.


Activity groups derive their channel from the authoritative request audit (web or MCP), not from caller-provided record fields. The UI refreshes on route entry and window focus, and has an explicit workspace refresh action. The service still runs only on requests; no scheduled GPT execution or background polling is introduced.
