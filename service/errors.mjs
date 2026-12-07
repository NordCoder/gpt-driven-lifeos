const codes = new Set(('NOT_CONFIGURED AUTH_REQUIRED AUTH_KEY_DUPLICATED SESSION_REVOKED SESSION_EXPIRED BUSY UNSAFE_SESSION_STATE FLOOD_WAIT CHAT_NOT_ALLOWED CHAT_NOT_FOUND ACCESS_DENIED INVALID_ARGUMENT CONNECTION_TIMEOUT RPC_TIMEOUT RESPONSE_LIMIT UNSUPPORTED_OPERATION INTERNAL_ERROR ATTACHMENT_NOT_FOUND ATTACHMENT_UNAVAILABLE ATTACHMENT_TOO_LARGE ATTACHMENT_INCOMPLETE ATTACHMENT_CDN_UNSUPPORTED ATTACHMENT_REFERENCE_EXPIRED ATTACHMENT_DC_MISMATCH ATTACHMENT_PARSE_LIMIT ATTACHMENT_MALFORMED').split(' '))
export function failure(code) {
  return Object.assign(new Error(code), { code })
}
export function mapError(error) {
  let code = codes.has(error?.code) ? error.code : 'INTERNAL_ERROR'
  if (codes.has(error?.message)) code = error.message
  const rpc = error?.text
  if (rpc === 'FLOOD_WAIT_%d' && Number.isSafeInteger(error.seconds) && error.seconds >= 0)
    return {code:'FLOOD_WAIT',retry_after_seconds:error.seconds}
  if (typeof rpc==='string' && /^FILE_REFERENCE_(?:EXPIRED|INVALID|EMPTY|[0-9]+_EXPIRED)$/.test(rpc)) code='ATTACHMENT_REFERENCE_EXPIRED'
  else if (typeof rpc==='string' && /^FILE_MIGRATE_[1-5]$/.test(rpc)) code='ATTACHMENT_DC_MISMATCH'
  else if (['AUTH_KEY_DUPLICATED','SESSION_REVOKED','SESSION_EXPIRED'].includes(rpc)) code = rpc
  else if (['AUTH_KEY_UNREGISTERED','AUTH_KEY_INVALID'].includes(rpc)) code = 'SESSION_REVOKED'
  else if (['CHANNEL_PRIVATE','CHAT_FORBIDDEN','USER_BANNED_IN_CHANNEL'].includes(rpc)) code = 'ACCESS_DENIED'
  else if (['CHANNEL_INVALID','PEER_ID_INVALID','CHAT_ID_INVALID'].includes(rpc)) code = 'CHAT_NOT_FOUND'
  else if (error?.code === 303) code = 'UNSAFE_SESSION_STATE'
  else if (error?.code === 401) code = 'AUTH_REQUIRED'
  else if (error?.constructor?.name === 'MtTimeoutError') code = 'RPC_TIMEOUT'
  return {code}
}
