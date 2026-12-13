const pattern = /^attachment:(los_[a-f0-9]{32})$/;

export function attachmentId(target) {
  return typeof target === 'string' ? pattern.exec(target)?.[1] || null : null;
}

export function attachmentMarkdown(item) {
  if (!attachmentId('attachment:' + item?.id)) throw new TypeError('Invalid attachment ID');
  const label = String(item.name || 'Attachment').replace(/[\\\[\]\r\n]/g, ' ');
  return '[' + label + '](attachment:' + item.id + ')';
}
