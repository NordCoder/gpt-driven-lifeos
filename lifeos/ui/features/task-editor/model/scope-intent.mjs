import { sectionMatchesTaskScope } from './task-scope.mjs';

const normalize = (value) =>
  String(value || '')
    .trim()
    .toLowerCase();
const sameSpan = (a, b) =>
  a.kind === b.kind && a.start === b.start && a.end === b.end && a.text === b.text;

// A command can replace the project on an explicitly linked template.
// Starting from a plain area or list instead moves the task out of it.
export function projectCommandScope(scope, projectId) {
  return projectId && !scope.project_id
    ? { project_id: projectId }
    : { ...scope, project_id: projectId };
}

export function resolveScopeCommands(
  candidates,
  {
    projects = [],
    sections = [],
    scope = {},
    sectionId = '',
    projectManual = false,
    sectionManual = false,
    parentId = '',
    rejectedSpans = [],
  } = {},
) {
  const values = { projectId: scope.project_id || '', sectionId };
  const diagnostics = [];
  const applied = [];
  const replacements = new Map();
  const rejected = (candidate) => rejectedSpans.some((span) => sameSpan(span, candidate));
  for (const kind of ['project', 'section']) {
    const group = candidates.filter((candidate) => candidate.kind === kind && !rejected(candidate));
    if (!group.length) continue;
    // A section attached to an unresolved project must not be interpreted
    // against the old destination. Reject the project first to opt into that.
    if (
      kind === 'section' &&
      candidates.some((candidate) => candidate.kind === 'project' && !rejected(candidate)) &&
      !applied.some((candidate) => candidate.kind === 'project')
    ) {
      diagnostics.push({ code: 'manual_conflict', kind });
      continue;
    }
    const invalid = group.find((candidate) => candidate.status !== 'valid');
    if (invalid) {
      diagnostics.push({ code: invalid.status, kind });
      continue;
    }
    if (group.length > 1) {
      diagnostics.push({ code: 'ambiguous', kind });
      continue;
    }
    const candidate = group[0];
    const records =
      kind === 'project'
        ? projects.filter((record) => !record.archived_at)
        : sections.filter((record) =>
            sectionMatchesTaskScope(record, projectCommandScope(scope, values.projectId)),
          );
    const matches = records.filter(
      (record) => normalize(record.title) === normalize(candidate.value),
    );
    if (matches.length !== 1) {
      const code = (matches.length ? 'ambiguous_' : 'unknown_') + kind;
      diagnostics.push({ code, kind });
      replacements.set(candidate, { ...candidate, status: code });
      continue;
    }
    const id = matches[0].id;
    const field = kind === 'project' ? 'projectId' : 'sectionId';
    const manual = kind === 'project' ? projectManual : sectionManual;
    if (parentId || (manual && values[field] !== id)) {
      diagnostics.push({ code: 'manual_conflict', kind });
      continue;
    }
    if (kind === 'project' && values.projectId !== id) {
      const nextScope = projectCommandScope(scope, id);
      const currentSection = sections.find((record) => record.id === values.sectionId);
      if (values.sectionId && !sectionMatchesTaskScope(currentSection, nextScope)) {
        if (sectionManual) {
          diagnostics.push({ code: 'manual_conflict', kind });
          continue;
        }
        values.sectionId = '';
      }
    }
    values[field] = id;
    applied.push(candidate);
  }
  return {
    ...values,
    applied,
    diagnostics,
    candidates: candidates.map((candidate) => replacements.get(candidate) || candidate),
  };
}

// Suggestions insert a quoted command, then normal resolution validates its
// exact title and scope. No hidden relation update on a prefix match.
export function scopeSuggestions(raw, { projects = [], sections = [], scope = {} } = {}) {
  const tail = raw.match(/(?:^|\s)(#project:|\/)(?:"([^"\r\n]*)"?|([\p{L}\d_-]*))$/iu);
  if (!tail) return null;
  const kind = tail[1] === '/' ? 'section' : 'project';
  const query = normalize(tail[2] ?? tail[3]);
  const start = tail.index + tail[0].indexOf(tail[1]);
  const records = (
    kind === 'project'
      ? projects.filter((record) => !record.archived_at)
      : sections.filter((record) => sectionMatchesTaskScope(record, scope))
  ).filter((record) => !/["\r\n]/u.test(record.title));
  const options = records
    .filter((record) => normalize(record.title).startsWith(query))
    .filter(
      (record) =>
        records.filter((other) => normalize(other.title) === normalize(record.title)).length === 1,
    )
    .slice(0, 8);
  return {
    kind,
    start,
    options: options.map((record) => ({
      id: record.id,
      title: record.title,
      text: tail[1] + '"' + record.title + '"',
    })),
  };
}
