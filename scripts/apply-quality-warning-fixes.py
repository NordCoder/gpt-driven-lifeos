"""One-time mechanical lint fixes after applying the reviewed formatting patch."""
from pathlib import Path

def replace_once(path, old, new):
    file = Path(path)
    text = file.read_text()
    if text.count(old) != 1:
        raise RuntimeError(f"Unexpected source in {path}")
    file.write_text(text.replace(old, new), encoding="utf-8")

replace_once(
    "lifeos/ui/app/model/useWorkspaceData.mjs",
    """  useEffect(() => {
    void load({ background: cache.current.has(active) });
    return () => {
      requestId.current++;
    };
  }, [active, load]);""",
    """  const invalidateLoad = useCallback(() => {
    requestId.current++;
  }, []);

  useEffect(() => {
    void load({ background: cache.current.has(active) });
    return invalidateLoad;
  }, [active, load, invalidateLoad]);""",
)
replace_once(
    "lifeos/ui/features/task-mutations/useTaskMutations.mjs",
    "  const { completed_at, routine_id, routine_date, scheduled_at, ...data } = record.data;",
    "  const { completed_at: _completedAt, routine_id: _routineId, routine_date: _routineDate, scheduled_at, ...data } = record.data;",
)
replace_once(
    "lifeos/ui/widgets/record-views/TaskListView.jsx",
    "[...grouped.values()].map((section, index) => {",
    "[...grouped.values()].map((section) => {",
)
# Match Prettier's layout for the longer destructuring declaration.
replace_once(
    "lifeos/ui/features/task-mutations/useTaskMutations.mjs",
    "  const { completed_at: _completedAt, routine_id: _routineId, routine_date: _routineDate, scheduled_at, ...data } = record.data;",
    """  const {
    completed_at: _completedAt,
    routine_id: _routineId,
    routine_date: _routineDate,
    scheduled_at,
    ...data
  } = record.data;""".replace("    ...data\n", "    ...data\n"),
)
