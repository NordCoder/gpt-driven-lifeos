export function subjectSummary(subject) {
  const { points, maximum, deadline, teacher, material } = subject?.data || {};
  const scores = Number.isFinite(points) && Number.isFinite(maximum) && maximum > 0;
  let resource = null;
  try {
    const url = new URL(material);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password)
      resource = url.href;
  } catch {
    // A missing or invalid resource is not a link.
  }
  return {
    scores: scores
      ? { points, maximum, progress: Math.max(0, Math.min(100, (points / maximum) * 100)) }
      : null,
    deadline:
      typeof deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null,
    teacher: typeof teacher === 'string' && teacher.trim() ? teacher : null,
    resource,
  };
}
