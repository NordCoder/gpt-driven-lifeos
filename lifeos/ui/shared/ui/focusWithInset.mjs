export function focusWithInset(button) {
  button.focus({ preventScroll: true, focusVisible: true });
  // A control under a sticky toolbar can still be fully inside the browser viewport.
  // In that case 'nearest' alone won't reveal it in Chromium.
  const box = button.getBoundingClientRect();
  const style = getComputedStyle(button);
  let block = 'nearest';
  if (box.top < parseFloat(style.scrollMarginTop)) block = 'start';
  else if (box.bottom > window.innerHeight - parseFloat(style.scrollMarginBottom)) block = 'end';
  button.scrollIntoView({ block, inline: 'nearest', behavior: 'instant' });
}
