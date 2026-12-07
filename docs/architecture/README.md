# Current architecture

The existing Site Worker composes owner-authorized Telegram transport, LifeOS HTTP API and React UI through `worker/entry.js`.

LifeOS uses D1-backed records with a machine-readable schema, revision checks, stable mutation keys, audit history and soft archive. MCP and HTTP share the service boundary. React is the sole supported LifeOS frontend. The legacy imperative renderer is retired; existing WorkspacePage data and schema remain supported by Core and MCP.

Telegram uses its independent read-only application RPC guard, dynamic owner policy and exclusive D1 session coordination. Preserve these invariants during frontend refactoring.

External provider calls are performed by ChatGPT connectors, not the Site. Operator playbooks remain in `lifeos/playbooks/`.

Architecture decisions: [decisions](../decisions/). Older technical records: [archive](../archive/).
