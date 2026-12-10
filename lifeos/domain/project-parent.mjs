// The direct parent must be an available project. Archived ancestors may
// remain in historical links; their visible descendants are promoted in UI.
// UNION terminates even for malformed imported cycles.
export const projectParentSql = `WITH RECURSIVE ancestors(id) AS (
  SELECT ?
  UNION
  SELECT p.project_id
  FROM lifeos_records p JOIN ancestors a ON p.id=a.id
  WHERE p.kind='Project' AND p.project_id IS NOT NULL
)
SELECT COUNT(*) AS ancestor_count
FROM ancestors a LEFT JOIN lifeos_records p ON p.id=a.id AND p.kind='Project'
HAVING SUM(CASE WHEN a.id=? THEN 1 ELSE 0 END)=0
  AND SUM(CASE WHEN p.id IS NOT NULL AND p.project_id IS NULL THEN 1 ELSE 0 END)=1
  AND EXISTS (SELECT 1 FROM lifeos_records
    WHERE id=? AND kind='Project' AND archived_at IS NULL
    AND COALESCE(json_extract(data_json,'$.status'),'active') NOT IN ('completed','cancelled'))`;

// Bind [parentId, parentId, movingId, parentId]. The SQL write itself
// checks ancestry again, so two simultaneous reparentings cannot form a cycle.
export const projectParentGuard = ` AND (? IS NULL OR EXISTS (${projectParentSql}))`;
