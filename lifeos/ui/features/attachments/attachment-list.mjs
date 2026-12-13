const fileId = (id) => typeof id === 'string' && /^los_[a-f0-9]{32}$/.test(id);

// Check the entire read identity before using any list data. Different owners
// can have the same idle mutation snapshot, so the owner ID matters as well.
export function currentAttachmentList(list, { id, state, cursor, attempt }) {
  if (
    state.phase === 'sending' ||
    list?.id !== id ||
    list.state !== state ||
    list.cursor !== cursor ||
    list.attempt !== attempt
  )
    return null;
  return list;
}

export function validAttachmentList(id, result) {
  if (
    !Array.isArray(result?.items) ||
    result.items.length > 100 ||
    typeof result.partial !== 'boolean' ||
    (result.partial ? !fileId(result.next_cursor) : result.next_cursor !== null)
  )
    return false;
  const ids = new Set();
  for (const item of result.items) {
    if (
      item?.record_id !== id ||
      !fileId(item.id) ||
      ids.has(item.id) ||
      typeof item.name !== 'string' ||
      !Number.isSafeInteger(item.revision) ||
      item.revision < 2
    )
      return false;
    ids.add(item.id);
  }
  return !result.partial || result.items.at(-1)?.id === result.next_cursor;
}
