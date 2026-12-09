# Recurrence v1 — Core lifecycle checkpoint

Structured recurrence is now an optional, validated Task data object. Existing repeat strings keep legacy behavior. No SQL migration and no new operation/tool. The composer does not yet emit structured rules.

- complete_tree plans a single successor from the authoritative server timestamp and saved anchor. The successor is inserted in the same D1 batch as the completed tree, revision/topology checks, group receipt and request audit.
- Successor is a sibling of the completed root. It inherits task data and scope, not descendants or completed_at. Archived/missing historical section membership is cleared; active section and parent revision are checked at insertion. Completing an ancestor with an open structured recurrent descendant is refused, rather than silently terminating the series.
- restore_tree restores the original records and archives the exact successor; modified successors or attached children cause a conflict. Group history includes the creation (before: null), and activity handles that snapshot. Exact replay returns the same saved result. Exhausted rules complete without a successor.
- Direct status changes into/out of completion for structured rules are refused. UI reopening uses restore_tree. Legacy tasks and their existing two-request completion are not migrated.
- The web-only tree operation boundary is unchanged; MCP does not gain complete_tree or restore_tree. Do not enable MCP creation of new recurrence rules in a workflow that expects to complete them through generic update.
- Next: connect the validated rule to shared TaskEditor, support explicit clearing and editing of rule, show derived readable repeat labels, handle recurrence errors in the UI, test create/complete/undo on browser and then complete full CI. No production deployment until that gate.
