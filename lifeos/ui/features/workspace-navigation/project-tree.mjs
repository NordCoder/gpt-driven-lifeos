export const availableProject = (project) =>
  !project.archived_at && !['completed', 'cancelled'].includes(project.data?.status);

// Stop at a missing/hidden parent, so children of archived or unavailable
// projects remain accessible. Never recurse into an imported cycle.
export function projectAncestors(project, projects) {
  return ancestorsById(project, new Map(projects.map((item) => [item.id, item])));
}

// Share one lookup across every path in a tree or a parent picker.
function ancestorsById(project, byId) {
  const seen = new Set([project.id]);
  const parents = [];
  let id = project.project_id;
  while (id && byId.has(id)) {
    if (seen.has(id)) return [];
    seen.add(id);
    const parent = byId.get(id);
    if (!availableProject(parent)) break;
    parents.push(parent);
    id = parent.project_id;
  }
  return parents.reverse();
}

export function projectTree(projects) {
  const visible = projects.filter(availableProject);
  const nodes = new Map(visible.map((item) => [item.id, { ...item, children: [] }]));
  const roots = [];
  for (const project of visible) {
    const ancestors = ancestorsById(project, nodes);
    const parent = nodes.get(ancestors.at(-1)?.id);
    const node = nodes.get(project.id);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export function projectNavigationPath(tree, id) {
  const find = (nodes, prefix) => {
    for (const node of nodes) {
      const path = [...prefix, node.id];
      if (node.id === id) return path;
      const child = find(node.children || [], path);
      if (child) return child;
    }
    return null;
  };
  for (const area of tree.areas) {
    const path = find(area.projects, [area.id]);
    if (path) return { group: 'areas', ancestors: path.slice(0, -1) };
  }
  const path = find(tree.standaloneProjects, []);
  return path ? { group: 'projects', ancestors: path.slice(0, -1) } : null;
}

export function projectParentOptions(projects, currentId) {
  const byId = new Map(projects.map((project) => [project.id, project]));
  return projects
    .filter((project) => {
      if (!availableProject(project) || project.id === currentId) return false;
      const seen = new Set();
      let next = project;
      while (next) {
        if (next.id === currentId || seen.has(next.id)) return false;
        seen.add(next.id);
        if (!next.project_id) return true;
        next = byId.get(next.project_id);
      }
      // The confirmed catalog may be partial; Core checks the full ancestry.
      return true;
    })
    .map((project) => ({
      id: project.id,
      title: [...ancestorsById(project, byId), project].map((item) => item.title).join(' / '),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
}
