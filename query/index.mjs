import { LIMITS, QueryError, cursorFor } from './contracts.mjs'
import { fetchOperation } from './gateway.mjs'
export {
  LIMITS,
  querySchema,
  parseAllowlist,
  prepareQuery,
  QueryError,
} from './contracts.mjs'

const recoverable = new Set([
  'CHAT_NOT_FOUND',
  'ACCESS_DENIED',
  'RESPONSE_LIMIT',
  'UNSUPPORTED_OPERATION',
])
const known = new Set([
  ...recoverable,
  'AUTH_KEY_DUPLICATED',
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'BUSY',
  'UNSAFE_SESSION_STATE',
  'FLOOD_WAIT',
  'CHAT_NOT_ALLOWED',
  'INVALID_ARGUMENT',
  'CONNECTION_TIMEOUT',
  'RPC_TIMEOUT',
  'AUTH_REQUIRED',
  'INTERNAL_ERROR',
  'NOT_CONFIGURED',
])
const enc = new TextEncoder()
export function encodedResponseBytes(data) {
  return enc.encode(
    JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      result: {
        content: [{ type: 'text', text: JSON.stringify(data) }],
        structuredContent: data,
      },
    }),
  ).byteLength
}
function errorFor(e, mapError) {
  const mapped = e instanceof QueryError ? { code: e.code } : mapError?.(e)
  const code = known.has(mapped?.code) ? mapped.code : 'INTERNAL_ERROR'
  const out = { code }
  if (
    code === 'FLOOD_WAIT' &&
    Number.isSafeInteger(mapped.retry_after_seconds) &&
    mapped.retry_after_seconds >= 0
  )
    out.retry_after_seconds = mapped.retry_after_seconds
  return out
}
function watch(promise, signal, ms) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
    }
    const stop = () => {
      cleanup()
      reject(new QueryError('RPC_TIMEOUT'))
    }
    const timer = setTimeout(stop, ms)
    signal?.addEventListener('abort', stop, { once: true })
    if (signal?.aborted) stop()
    promise.then(
      (v) => {
        cleanup()
        resolve(v)
      },
      (e) => {
        cleanup()
        reject(e)
      },
    )
  })
}
export async function executeQuery(
  plan,
  { call, signal, executionId = crypto.randomUUID(), mapError },
) {
  const started = Date.now(),
    memo = new Map()
  const out = {
    execution_id: executionId,
    status: 'ok',
    messages: {},
    results: plan.operations.map((op) => ({
      operation_id: op.operation_id,
      status: 'skipped',
    })),
    stats: { application_rpcs: 0, rpc_cache_hits: 0, unique_messages: 0 },
    truncated: false,
    warnings: [],
    limits: {
      max_messages: plan.max_messages,
      max_response_bytes: plan.max_response_bytes,
      execution_budget_ms: plan.execution_budget_ms,
      application_rpcs: LIMITS.application_rpcs,
    },
  }
  let pending = plan.operations.length
  const fits = () =>
    encodedResponseBytes(out) + 512 + pending * 256 <= plan.max_response_bytes
  async function rpc(body) {
    if (signal?.aborted || Date.now() - started >= plan.execution_budget_ms)
      throw new QueryError('RPC_TIMEOUT')
    const key = JSON.stringify(body)
    if (memo.has(key)) {
      out.stats.rpc_cache_hits++
      return memo.get(key)
    }
    if (out.stats.application_rpcs >= LIMITS.application_rpcs)
      throw new QueryError('RESPONSE_LIMIT')
    out.stats.application_rpcs++
    const raw = await watch(
      Promise.resolve().then(() => call(body)),
      signal,
      Math.max(1, plan.execution_budget_ms - (Date.now() - started)),
    )
    memo.set(key, raw)
    return raw
  }
  for (const [index, op] of plan.operations.entries()) {
    pending--
    const result = out.results[index]
    const remaining = plan.max_messages - out.stats.unique_messages
    try {
      if (signal?.aborted || Date.now() - started >= plan.execution_budget_ms)
        throw new QueryError('RPC_TIMEOUT')
      if (!remaining && !['get_chat_info', 'list_chats'].includes(op.type))
        throw new QueryError('RESPONSE_LIMIT')
      const data = await fetchOperation(plan, op, rpc, remaining)
      Object.assign(result, {
        status: 'ok',
        has_more: Boolean(data.more),
        truncated: false,
      })
      if (data.more && data.position)
        result.next_cursor = cursorFor(op, data.position)
      if (data.chat) result.chat = data.chat
      if (data.chats) result.chats = data.chats
      if (data.messages) {
        result.message_refs = []
        for (const m of data.messages) {
          const ref = m.chat_id + '/' + m.id,
            fresh = !Object.hasOwn(out.messages, ref)
          result.message_refs.push(ref)
          if (fresh) {
            out.messages[ref] = m
            out.stats.unique_messages++
          }
          if (fits()) continue
          // Keep the first oversized message addressable even when a caller selected a tiny budget.
          if (fresh && !result.message_refs.slice(0, -1).length) {
            const letters = Array.from(m.text)
            while (letters.length && !fits()) {
              letters.length = Math.floor(letters.length / 2)
              m.text = letters.join('')
              m.text_truncated = true
            }
            if (fits()) continue
          }
          result.message_refs.pop()
          if (fresh) {
            delete out.messages[ref]
            out.stats.unique_messages--
          }
          result.status = 'partial'
          result.has_more = true
          result.truncated = true
          const last = result.message_refs.at(-1)
          if (last)
            result.next_cursor = cursorFor(op, Number(last.split('/').at(-1)))
          else if (op.cursor) result.next_cursor = op.cursor
          else delete result.next_cursor
          break
        }
      }
      while (result.chats?.length && !fits()) {
        result.chats.pop()
        result.status = 'partial'
        result.has_more = true
        result.truncated = true
        if (result.chats.length)
          result.next_cursor = cursorFor(op, op.position + result.chats.length)
        else if (op.cursor) result.next_cursor = op.cursor
        else delete result.next_cursor
      }
      if (!fits()) {
        delete result.chat
        delete result.chats
        throw new QueryError('RESPONSE_LIMIT')
      }
      if (result.truncated) {
        out.status = 'partial'
        out.truncated = true
        break
      }
    } catch (e) {
      const error = errorFor(e, mapError)
      Object.assign(result, { status: 'error', error })
      out.status = 'partial'
      if (error.code === 'RESPONSE_LIMIT') {
        out.truncated = true
        break
      }
      if (!recoverable.has(error.code)) {
        out.terminal_error = error
        break
      }
    }
  }
  out.stats.elapsed_ms = Date.now() - started
  return out
}
