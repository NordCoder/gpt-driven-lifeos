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
    const command = (event.ctrlKey || event.metaKey) && !event.altKey && !rightAlt;
    const search = command && (event.code === 'KeyK' || event.key?.toLowerCase() === 'k');
    const editable = event.target?.closest?.(
      'input, textarea, select, [role="textbox"], [contenteditable]:not([contenteditable="false"])',
    );
    // Support Cyrillic keyboards without stealing Ctrl+Y on QWERTZ layouts.
    const undoKey =
      event.key?.toLowerCase() === 'z' || (event.code === 'KeyZ' && !/^[a-z]$/i.test(event.key));
    const undo =
      command &&
      undoKey &&
      !editable &&
      !target.document.querySelector(
        '.action-menu-panel, form.task-editor, [role="dialog"], [role="menu"], [role="listbox"]',
      );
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
    let action;
    if (search || altSearch) action = actions.search;
    else if (quickAdd) action = actions.quickAdd;
    else if (undo) action = actions.undo;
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
