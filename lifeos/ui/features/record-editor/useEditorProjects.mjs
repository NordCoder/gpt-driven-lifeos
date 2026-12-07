import { useEffect, useState } from 'react';
import { readAll } from '../../shared/api/pagination.mjs';

export function useEditorProjects(editor) {
  const [projects, setProjects] = useState([]);
  useEffect(() => {
    if (editor?.kind !== 'Task') return;
    let active = true;
    readAll({ kind: 'Project' }).then(
      (result) => {
        if (active) setProjects(result.items);
      },
      () => {
        if (active) setProjects([]);
      },
    );
    return () => {
      active = false;
    };
  }, [editor]);
  return projects;
}
