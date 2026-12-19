// Track the physical key. On Windows AltGr may also set ctrlKey, and the
// character returned by event.key depends on the active keyboard layout.
export function bindWorkspaceShortcuts(target, actions) {
  let rightAlt = false;
  const reset = () => {
    rightAlt = false;
  };
  const keyup = (event) => {
    if (event.code === 'AltRight' || event.key === 'AltGraph') reset();
  };
  const keydown = (event) => {
    if (event.code === 'AltRight' || event.key === 'AltGraph') {
      rightAlt = true;
      return;
    }
    if (event.isComposing || event.repeat || event.defaultPrevented || event.shiftKey) return;
    const command =
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !rightAlt &&
      (event.code === 'KeyK' || event.key?.toLowerCase() === 'k');
    const editable = event.target?.closest?.('input, textarea, select, [contenteditable="true"]');
    const desktop = target.matchMedia?.('(min-width: 761px)').matches;
    const altSearch =
      desktop &&
      rightAlt &&
      event.code === 'KeyF' &&
      !event.metaKey &&
      (event.altKey || event.getModifierState?.('AltGraph')) &&
      !(editable && (event.ctrlKey || event.getModifierState?.('AltGraph')));
    const quickAdd =
      desktop &&
      !editable &&
      !rightAlt &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      (event.code === 'KeyQ' || event.key?.toLowerCase() === 'q');
    const action = command || altSearch ? actions.search : quickAdd ? actions.quickAdd : null;
    if (action && !target.document.querySelector('[aria-modal="true"]')) {
      event.preventDefault();
      action();
    }
  };
  target.addEventListener('keydown', keydown);
  target.addEventListener('keyup', keyup);
  target.addEventListener('blur', reset);
  return () => {
    target.removeEventListener('keydown', keydown);
    target.removeEventListener('keyup', keyup);
    target.removeEventListener('blur', reset);
  };
}
