export function markdownFilename(title) {
  const safe = String(title || 'Untitled')
    .replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, '_')
    .replace(/^[. ]+|[. ]+$/g, '')
    .slice(0, 120);
  return (safe || 'Untitled') + '.md';
}

export function exportMarkdown(title, body) {
  const blob = new Blob([body], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = markdownFilename(title);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
