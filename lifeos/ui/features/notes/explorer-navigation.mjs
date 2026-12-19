const rows = '[data-folder-open]:enabled, [data-note-open]:enabled';
const keys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);

// Use the displayed tree so search, collapsed branches and locks keep their normal behavior.
export function navigateExplorer(event) {
  const { key, target, currentTarget: tree } = event;
  if (
    !keys.has(key) ||
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    !target.matches('[data-folder-open], [data-folder-toggle], [data-note-open]') ||
    tree.querySelector('[data-dragging]')
  )
    return;

  event.preventDefault();
  const folder = target.closest('[data-folder-row]');
  const row = folder?.querySelector('[data-folder-open]') ?? target;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const expand = key === 'ArrowRight';
    if (folder && expand !== (row.getAttribute('aria-expanded') === 'true')) {
      // Only the disclosure button can expand here. A locked folder needs explicit activation.
      folder.querySelector('[data-folder-toggle]:enabled')?.click();
      return;
    }
    const item = row.closest('li');
    if (expand) item.querySelector('ul')?.querySelector(rows)?.focus();
    else
      item.parentElement
        .closest('[data-folder-path]')
        ?.querySelector(':scope > [data-folder-row] > [data-folder-open]:enabled')
        ?.focus();
    return;
  }
  const visible = Array.from(tree.querySelectorAll(rows));
  if (key === 'Home') visible[0]?.focus();
  else if (key === 'End') visible.at(-1)?.focus();
  else visible[visible.indexOf(row) + (key === 'ArrowDown' ? 1 : -1)]?.focus();
}
