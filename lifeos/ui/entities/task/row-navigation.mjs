const title = 'button.task-row-title';
const check = 'button.task-row-check';

function column(button) {
  const scope = button.closest(
    '.week-view-grid, .week-unscheduled, .week-view-backlog, [role="dialog"], main',
  );
  return scope ? Array.from(scope.querySelectorAll(button.matches(check) ? check : title)) : [];
}

function available(button) {
  return (
    button?.isConnected &&
    !button.disabled &&
    !button.closest('[inert], [aria-hidden="true"]') &&
    button.getClientRects().length > 0
  );
}

function neighbor(buttons, start, step) {
  for (let i = start; i >= 0 && i < buttons.length; i += step) {
    if (available(buttons[i])) return buttons[i];
  }
}

function focus(button) {
  button.focus({ preventScroll: true, focusVisible: true });
  // A row under the toolbar can still be fully inside the browser viewport.
  // In that case 'nearest' alone won't reveal it in Chromium.
  const box = button.getBoundingClientRect();
  const style = getComputedStyle(button);
  let block = 'nearest';
  if (box.top < parseFloat(style.scrollMarginTop)) block = 'start';
  else if (box.bottom > window.innerHeight - parseFloat(style.scrollMarginBottom)) block = 'end';
  button.scrollIntoView({ block, inline: 'nearest', behavior: 'instant' });
}

// Move in the rendered order, including subtasks and adjacent sections.
// Keep regular Tab order and leave all editor and drag-handle keys alone.
export function navigateTaskRow(event) {
  if (
    event.defaultPrevented ||
    event.nativeEvent?.isComposing ||
    event.altKey ||
    event.shiftKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return;
  const { currentTarget: button, key } = event;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const other = button.closest('.task-row')?.querySelector(key === 'ArrowLeft' ? check : title);
    if (other !== button && available(other)) {
      event.preventDefault();
      focus(other);
    }
    return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
  const buttons = column(button);
  const index = buttons.indexOf(button);
  if (index < 0) return;
  event.preventDefault();
  const step = key === 'ArrowDown' || key === 'Home' ? 1 : -1;
  const start = key === 'Home' ? 0 : key === 'End' ? buttons.length - 1 : index + step;
  const next = neighbor(buttons, start, step);
  if (next) focus(next);
}

export function advanceAfterCompletion(button) {
  if (document.activeElement !== button) return;
  const controls = column(button);
  const index = controls.indexOf(button);
  if (index < 0) return;
  // Let React disable the entire completing branch first. Leave focus alone
  // if the user moved it elsewhere while the write was starting.
  requestAnimationFrame(() => {
    if (document.activeElement !== document.body || available(button)) return;
    const next = neighbor(controls, index + 1, 1) ?? neighbor(controls, index - 1, -1);
    if (next) focus(next);
  });
}
