// UNION (not UNION ALL) makes ancestry traversal finite even for imported cycles.
// A valid new parent chain reaches a real root and never contains the moving task.
export const parentChainSql = `WITH RECURSIVE ancestors(id) AS (
  SELECT ?
  UNION
  SELECT json_extract(p.data_json,'$.parent_id')
  FROM lifeos_records p JOIN ancestors a ON p.id=a.id
  WHERE p.kind='Task' AND json_extract(p.data_json,'$.parent_id') IS NOT NULL
)
SELECT COUNT(*) AS ancestor_count
FROM ancestors a LEFT JOIN lifeos_records p ON p.id=a.id AND p.kind='Task'
HAVING SUM(CASE WHEN a.id=? THEN 1 ELSE 0 END)=0
  AND SUM(CASE WHEN p.id IS NOT NULL AND json_extract(p.data_json,'$.parent_id') IS NULL THEN 1 ELSE 0 END)=1`;

// Bind [newParent, newParent, taskId]. NULL bypasses the guard for edits that
// don't introduce a parent link (including explicit detach/legacy repair).
export const parentChainGuard = ` AND (? IS NULL OR EXISTS (${parentChainSql}))`;
