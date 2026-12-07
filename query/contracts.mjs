import Long from 'long'

export const LIMITS = Object.freeze({
  operations: 12,
  per_operation: 99,
  messages: 160,
  response_bytes: 131072,
  execution_ms: 30000,
  application_rpcs: 24,
  allowlist_entries: 128,
  catalog_entries: 1200,
})
export class QueryError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}
const fail = (code = 'INVALID_ARGUMENT') => {
  throw new QueryError(code)
}
const int = (minimum, maximum) => ({ type: 'integer', minimum, maximum })
const str = (minLength, maxLength, pattern) => ({
  type: 'string',
  minLength,
  maxLength,
  ...(pattern && { pattern }),
})
const msgId = int(1, 2147483647)
const date = str(
  20,
  25,
  '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(Z|[+-][0-9]{2}:[0-9]{2})$',
)
const page = {
  limit: int(1, LIMITS.per_operation),
  cursor: str(1, 160, '^[a-z0-9_:.|-]+$'),
}
const chat = { chat_id: str(6, 24, '^(channel|group|user|saved):[1-9][0-9]{0,15}$') }
const opid = str(1, 32, '^[A-Za-z0-9_-]+$')
const op = (type, properties, required = []) => ({
  type: 'object',
  additionalProperties: false,
  properties: {
    type: { const: type, type: 'string' },
    operation_id: opid,
    ...properties,
  },
  required: [
    'type',
    'operation_id',
    ...('chat_id' in properties ? ['chat_id'] : []),
    ...required,
  ],
})
const shapes = [
  op('list_chats', page),
  op('get_chat_info', chat),
  op('get_message', { ...chat, message_id: msgId }, ['message_id']),
  op('get_messages', { ...chat, ...page }),
  op(
    'search_messages',
    { ...chat, ...page, query: str(1, 160), from: date, to: date },
    ['query'],
  ),
  op(
    'get_message_context',
    {
      ...chat,
      message_id: msgId,
      before: int(0, 20),
      after: int(0, 20),
      cursor: page.cursor,
    },
    ['message_id'],
  ),
  op('get_thread', { ...chat, ...page, root_id: msgId }, ['root_id']),
  op('get_unread_messages', { ...chat, ...page }),
  op('get_messages_since', { ...chat, ...page, after_id: msgId, since: date }),
  op('get_messages_by_date', { ...chat, ...page, from: date, to: date }, [
    'from',
    'to',
  ]),
]
export const querySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['operations'],
  properties: {
    operations: {
      type: 'array',
      minItems: 1,
      maxItems: LIMITS.operations,
      items: { oneOf: shapes },
    },
    response_mode: {
      type: 'string',
      enum: ['compact', 'standard', 'detailed'],
    },
    max_messages: int(1, LIMITS.messages),
    max_response_bytes: int(16384, LIMITS.response_bytes),
    execution_budget_ms: int(1000, LIMITS.execution_ms),
  },
}
const plain = (v) =>
  v !== null &&
  typeof v === 'object' &&
  [null, Object.prototype].includes(Object.getPrototypeOf(v))
function validate(v, s) {
  if (s.type === 'object') {
    if (!plain(v) || s.required.some((k) => !Object.hasOwn(v, k))) fail()
    for (const k of Object.keys(v)) {
      if (!Object.hasOwn(s.properties, k)) fail()
      validate(v[k], s.properties[k])
    }
  } else if (s.type === 'array') {
    if (!Array.isArray(v) || v.length < s.minItems || v.length > s.maxItems)
      fail()
    for (const item of v) {
      const shape = shapes.find((s) => s.properties.type.const === item?.type)
      if (!shape) fail('UNSUPPORTED_OPERATION')
      validate(item, shape)
    }
  } else if (s.type === 'integer') {
    if (!Number.isInteger(v) || v < s.minimum || v > s.maximum) fail()
  } else if (
    typeof v !== 'string' ||
    (s.pattern && !new RegExp(s.pattern).test(v)) ||
    v.length < s.minLength ||
    v.length > s.maxLength ||
    (s.enum && !s.enum.includes(v)) ||
    (s.const && s.const !== v)
  )
    fail()
}
export function parseAllowlist(raw = '[]') {
  let entries
  try {
    entries = JSON.parse(raw)
  } catch {
    fail('NOT_CONFIGURED')
  }
  if (!Array.isArray(entries) || entries.length > LIMITS.allowlist_entries)
    fail('NOT_CONFIGURED')
  const allow = new Map()
  for (const entry of entries) {
    if (
      !plain(entry) ||
      !['group', 'channel', 'supergroup'].includes(entry.kind) ||
      typeof entry.title !== 'string' ||
      !entry.title.trim() ||
      entry.title.length > 128 ||
      typeof entry.id !== 'string' ||
      !/^[1-9][0-9]{0,15}$/.test(entry.id) ||
      !Number.isSafeInteger(Number(entry.id)) ||
      Object.keys(entry).some(
        (k) => !['kind', 'title', 'id', 'access_hash'].includes(k),
      )
    )
      fail('NOT_CONFIGURED')
    const group = entry.kind === 'group'
    const key = (group ? 'group:' : 'channel:') + entry.id
    if (allow.has(key)) fail('NOT_CONFIGURED')
    const peer = group
      ? { _: 'inputPeerChat', chatId: Number(entry.id) }
      : { _: 'inputPeerChannel', channelId: Number(entry.id) }
    if (!group) {
      if (
        typeof entry.access_hash !== 'string' ||
        !/^(-?[1-9][0-9]{0,18}|0)$/.test(entry.access_hash)
      )
        fail('NOT_CONFIGURED')
      const hash = BigInt(entry.access_hash)
      if (BigInt.asIntN(64, hash) !== hash) fail('NOT_CONFIGURED')
      peer.accessHash = Long.fromString(entry.access_hash)
    } else if (entry.access_hash !== undefined) fail('NOT_CONFIGURED')
    allow.set(key, { chat_id: key, title: entry.title, kind: entry.kind, peer })
  }
  return allow
}
export function timestamp(v) {
  if (v === undefined) return undefined
  const sec = Date.parse(v) / 1000
  const [year, month, day] = v.slice(0, 10).split('-').map(Number)
  const d = new Date(Date.UTC(year, month - 1, day))
  if (
    d.getUTCDate() !== day ||
    d.getUTCMonth() !== month - 1 ||
    !Number.isInteger(sec) ||
    sec <= 0 ||
    sec > 2147483647 ||
    v.slice(11, 13) === '24'
  )
    fail()
  return sec
}
// Cursors select a public position. Each request independently supplies and validates its filters and permissions.
export function cursorFor(op, position) {
  return [op.type, op.chat_id ?? 'all', position].join('|')
}
export function prepareQuery(args, allowlist) {
  validate(args, querySchema)
  const ids = new Set()
  const operations = args.operations.map((op) => {
    if (ids.has(op.operation_id)) fail()
    ids.add(op.operation_id)
    if (op.chat_id && !Number.isSafeInteger(Number(op.chat_id.split(':')[1]))) fail()
    if (op.chat_id && allowlist && !allowlist.has(op.chat_id)) fail('CHAT_NOT_ALLOWED')
    const start = timestamp(op.from ?? op.since),
      end = timestamp(op.to)
    if (start !== undefined && end !== undefined && start >= end) fail()
    if (op.type === 'get_messages_since' && !op.after_id && !start) fail()
    if (op.query !== undefined && !op.query.trim()) fail()
    let position = 0
    if (op.cursor !== undefined) {
      const last = op.cursor.split('|').at(-1)
      if (!/^[1-9][0-9]{0,9}$/.test(last)) fail()
      position = Number(last)
      if (position > 2147483647 || op.cursor !== cursorFor(op, position)) fail()
      if (op.type === 'list_chats' && position > LIMITS.catalog_entries)
        fail()
    }
    return { ...op, start, end, position, limit: op.limit ?? 24 }
  })
  return {
    operations,
    allowlist,
    response_mode: args.response_mode ?? 'standard',
    max_messages: args.max_messages ?? 64,
    max_response_bytes: args.max_response_bytes ?? 65536,
    execution_budget_ms: args.execution_budget_ms ?? 20000,
  }
}
