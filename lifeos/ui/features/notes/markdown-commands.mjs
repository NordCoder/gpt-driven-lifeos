// CodeMirror offsets refer to LF-normalized text. The editor itself retains
// its configured line separator when serializing the document.
export function markdownCommand(text, range, command) {
  const { from, to, anchor, head } = range;
  if (from < 0 || to < from || to > text.length) return null;
  const selected = text.slice(from, to);
  const reverse = anchor > head;
  const wrap = (left, right, toggle = true) => {
    if (
      toggle &&
      from >= left.length &&
      text.slice(from - left.length, from) === left &&
      text.slice(to, to + right.length) === right
    ) {
      const start = from - left.length;
      const end = start + selected.length;
      return {
        changes: { from: start, to: to + right.length, insert: selected },
        selection: { anchor: reverse ? end : start, head: reverse ? start : end },
      };
    }
    const start = from + left.length;
    const end = start + selected.length;
    return {
      changes: { from, to, insert: left + selected + right },
      selection: { anchor: reverse ? end : start, head: reverse ? start : end },
    };
  };
  if (command === 'bold') return wrap('**', '**');
  if (command === 'italic') {
    // Do not mistake a bold pair for an existing italic delimiter.
    const left = text.slice(0, from).match(/\*+$/)?.[0].length || 0;
    const right = text.slice(to).match(/^\*+/)?.[0].length || 0;
    return wrap('*', '*', left % 2 === 1 && right % 2 === 1);
  }
  if (command === 'code') {
    const ticks = '\x60';
    if (!selected.includes('\n')) return wrap(ticks, ticks);
    const longest = Math.max(2, ...(selected.match(/\x60+/g) || []).map((run) => run.length));
    const fence = ticks.repeat(longest + 1);
    const before = from > 0 && text[from - 1] !== '\n' ? '\n' : '';
    const after = to < text.length && text[to] !== '\n' ? '\n' : '';
    return wrap(before + fence + '\n', '\n' + fence + after, false);
  }
  if (command === 'tag') {
    if (selected && !/^[\p{L}\p{N}_/-]+$/u.test(selected)) return null;
    if (from > 0 && text[from - 1] === '#') return null;
    const insert = '#' + selected;
    return {
      changes: { from, to, insert },
      selection: { anchor: from + insert.length },
    };
  }
  if (command === 'wiki') {
    // Opening brackets trigger the existing wiki completion engine.
    if (!selected) return { changes: { from, to, insert: '[[' }, selection: { anchor: from + 2 } };
    if (/[\[\]\n|]/.test(selected)) return null;
    return wrap('[[', ']]');
  }
  const prefix = { heading: '## ', bullet: '- ', task: '- [ ] ', quote: '> ' }[command];
  if (!prefix) return null;
  const start = from === 0 ? 0 : text.lastIndexOf('\n', from - 1) + 1;
  // A selection ending at the start of the next line excludes that line.
  const last = to > from && text[to - 1] === '\n' ? to - 1 : to;
  const newline = text.indexOf('\n', last);
  const end = newline < 0 ? text.length : newline;
  const lines = text.slice(start, end).split('\n');
  const remove = lines.every((line) => line.startsWith(prefix));
  const insert = lines
    .map((line) => (remove ? line.slice(prefix.length) : prefix + line))
    .join('\n');
  const mapPosition = (position) => {
    let oldOffset = start;
    let newOffset = start;
    for (const line of lines) {
      if (position <= oldOffset + line.length) {
        const col = position - oldOffset;
        return newOffset + (remove ? Math.max(0, col - prefix.length) : col + prefix.length);
      }
      oldOffset += line.length + 1;
      newOffset += line.length + 1 + (remove ? -prefix.length : prefix.length);
    }
    return position + insert.length - (end - start);
  };
  return {
    changes: { from: start, to: end, insert },
    selection: { anchor: mapPosition(anchor), head: mapPosition(head) },
  };
}

export function visibleNotesHeight({ layoutHeight, height, offsetTop, scale, top }) {
  if (
    ![layoutHeight, height, offsetTop, scale, top].every(Number.isFinite) ||
    Math.abs(scale - 1) > 0.02 ||
    height <= 0 ||
    layoutHeight - height < 80
  )
    return null;
  const bottom = Math.min(layoutHeight, height + offsetTop);
  return Math.max(0, Math.floor(bottom - Math.max(0, top)));
}
