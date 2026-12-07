import Long from 'long'
import { QueryError } from './contracts.mjs'
import {attachmentMetadata} from '../attachments/media.mjs'

const numericId = (value) => Number.isSafeInteger(value) && value > 0
function peerKey(peer) {
  if (peer?._ === 'peerChannel' && numericId(peer.channelId))
    return 'channel:' + peer.channelId
  if (peer?._ === 'peerChat' && numericId(peer.chatId))
    return 'group:' + peer.chatId
  if (peer?._ === 'peerUser' && numericId(peer.userId))
    return 'user:' + peer.userId
}
const rawChatKey = chat => chat.raw_key ?? (chat.chat_id.startsWith('saved:')?'user:'+chat.chat_id.slice(6):chat.chat_id)
const chatSummary = ({ chat_id, kind, title }) => ({ chat_id, kind, title })
const history = (peer, limit, offsetId = 0) => ({
  _: 'messages.getHistory',
  peer,
  limit,
  offsetId,
  offsetDate: 0,
  addOffset: 0,
  minId: 0,
  maxId: 0,
  hash: Long.ZERO,
})
function scopedMessages(res, chat) {
  if (!Array.isArray(res?.messages)) throw new QueryError('INTERNAL_ERROR')
  return res.messages
    .filter((m) => {
      if (m._ === 'messageEmpty') return false
      if (
        !['message', 'messageService'].includes(m._) ||
        !numericId(m.id) || !Number.isInteger(m.date) || m.date < 0 || m.date > 2147483647 ||
        peerKey(m.peerId) !== rawChatKey(chat)
      )
        throw new QueryError('CHAT_NOT_ALLOWED')
      return !m.noforwards
    })
    .sort((a, b) => b.id - a.id)
}
function messageLinks(entities, text) {
  const links = []
  if (!Array.isArray(entities)) return links
  for (const entity of entities) {
    if (entity?._ !== 'messageEntityTextUrl' && entity?._ !== 'messageEntityUrl') continue
    const {offset, length} = entity
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) ||
        offset < 0 || length <= 0 || length > text.length - offset) continue
    // Telegram offsets use UTF-16 code units, the same units as String.slice.
    const label = text.slice(offset, offset + length)
    const url = entity._ === 'messageEntityTextUrl' ? entity.url : label
    if (typeof url !== 'string' || url.length > 4096 || !/^https?:\/\//i.test(url)) continue
    try {
      const parsed = new URL(url)
      if (!parsed.hostname || parsed.username || parsed.password) continue
    } catch { continue }
    links.push({text: label, url})
    if (links.length === 24) break
  }
  return links
}
function serialise(m, chat, mode) {
  const max = { compact: 384, standard: 1600, detailed: 8192 }[mode]
  const rawText = typeof m.message === 'string' ? m.message : ''
  const chars = Array.from(rawText)
  const data = {
    chat_id: chat.chat_id,
    id: m.id,
    date: new Date(m.date * 1000).toISOString(),
    text: chars.slice(0, max).join(''),
  }
  if (chars.length > max) data.text_truncated = true
  const links = messageLinks(m.entities, data.text)
  if (links.length) data.links = links
  if (m.replyTo?.replyToMsgId) {
    const replyChat = peerKey(m.replyTo.replyToPeerId)
    if (!m.replyTo.replyToPeerId || replyChat === rawChatKey(chat)) data.reply_to_id = m.replyTo.replyToMsgId
  }
  if (m.replyTo?.replyToTopId && (!m.replyTo.replyToPeerId || peerKey(m.replyTo.replyToPeerId)===rawChatKey(chat))) data.thread_root_id = m.replyTo.replyToTopId
  if (m.media && m.media._ !== 'messageMediaEmpty') data.media_type = m.media._
  const attachments=attachmentMetadata(m)
  if(attachments.length)data.attachments=attachments
  if (m._ === 'messageService') data.service = true
  if (mode !== 'compact') {
    if (chat.peer._ === 'inputPeerChannel')
      data.link = 'https://t.me/c/' + chat.peer.channelId + '/' + m.id
    if (m.editDate) data.edited_at = new Date(m.editDate * 1000).toISOString()
    const author = peerKey(m.fromId)
    if (author && (author.startsWith('user:') || author===rawChatKey(chat))) data.author_id = author
  }
  if (mode === 'detailed' && m.views !== undefined) data.views = m.views
  return data
}
export async function getRawMessage(chat,id,rpc){
 const request=chat.peer._==='inputPeerChannel'?{_:'channels.getMessages',channel:{...chat.peer,_:'inputChannel'},id:[{_:'inputMessageID',id}]}:{...history(chat.peer,1,id),addOffset:-1}
 const matches=scopedMessages(await rpc(request),chat).filter(m=>m.id===id)
 if(matches.length!==1)throw new QueryError('ATTACHMENT_NOT_FOUND')
 return matches[0]
}
async function dialogFor(chat, rpc) {
  const res = await rpc({
    _: 'messages.getPeerDialogs',
    peers: [{ _: 'inputDialogPeer', peer: chat.peer }],
  })
  const d = res?.dialogs?.find(
    (d) => d._ === 'dialog' && peerKey(d.peer) === rawChatKey(chat),
  )
  if (!d) throw new QueryError('CHAT_NOT_FOUND')
  if (![d.topMessage,d.readInboxMaxId,d.unreadCount].every(v=>Number.isInteger(v)&&v>=0&&v<=2147483647)) throw new QueryError('INTERNAL_ERROR')
  return d
}
export async function fetchOperation(plan, op, rpc, remaining) {
  if (op.type === 'list_chats') {
    const all = [...plan.allowlist.values()].sort((a, b) =>
      a.chat_id.localeCompare(b.chat_id, 'en'),
    )
    const items = all
      .slice(op.position, op.position + op.limit)
      .map(chatSummary)
    return {
      chats: items,
      position: op.position + items.length,
      more: op.position + items.length < all.length,
    }
  }
  const chat = plan.allowlist.get(op.chat_id)
  if (op.type === 'get_chat_info') {
    const d = await dialogFor(chat, rpc)
    return {
      chat: {
        ...chatSummary(chat),
        latest_id: d.topMessage,
        unread_count: d.unreadCount,
        read_inbox_max_id: d.readInboxMaxId,
      },
    }
  }
  let minimum = op.after_id ?? 0
  if (op.type === 'get_unread_messages')
    minimum = (await dialogFor(chat, rpc)).readInboxMaxId
  const limit = Math.min(op.limit, remaining)
  let request = history(chat.peer, limit + 1, op.position)
  let windowed = false
  if (op.type === 'get_message') {
    windowed = true
    // Basic-group messages.getMessages is account-wide. Anchor history on the allowed peer.
    if (chat.peer._ !== 'inputPeerChannel')
      request = { ...request, offsetId: op.message_id, addOffset: -1, limit: 1 }
    else
      request = {
        _: 'channels.getMessages',
        channel: { ...chat.peer, _: 'inputChannel' },
        id: [{ _: 'inputMessageID', id: op.message_id }],
      }
  } else if (op.type === 'get_message_context') {
    windowed = true
    const before = op.before ?? 3,
      after = op.after ?? 3
    request = {
      ...request,
      offsetId: op.message_id,
      addOffset: -(after + 1),
      limit: after + 1 + before,
    }
  } else if (op.type === 'get_thread') {
    if (chat.peer._ !== 'inputPeerChannel') throw new QueryError('UNSUPPORTED_OPERATION')
    request = { ...request, _: 'messages.getReplies', msgId: op.root_id }
  } else if (op.type === 'search_messages') {
    request = {
      _: 'messages.search',
      peer: chat.peer,
      q: op.query,
      filter: { _: 'inputMessagesFilterEmpty' },
      minDate: Math.max(0, (op.start ?? 1) - 1),
      maxDate: op.end ?? 0,
      offsetId: op.position,
      addOffset: 0,
      limit: limit + 1,
      maxId: 0,
      minId: 0,
      hash: Long.ZERO,
    }
  } else {
    request.minId = minimum
    request.offsetDate = op.position ? 0 : (op.end ?? 0)
  }
  const raw = await rpc(request)
  const scoped = scopedMessages(raw, chat)
  let relevant = scoped
  if (op.type === 'get_message')
    relevant = scoped.filter((m) => m.id === op.message_id)
  if (op.type === 'get_message_context') {
    const after = op.after ?? 3
    const newer = after ? scoped.filter((m) => m.id > op.message_id).slice(-after) : []
    const older = scoped
      .filter((m) => m.id < op.message_id)
      .slice(0, op.before ?? 3)
    relevant = [
      ...newer,
      ...scoped.filter((m) => m.id === op.message_id),
      ...older,
    ]
  }
  relevant = relevant.filter(
    (m) =>
      (!op.position || m.id < op.position) &&
      m.id > minimum &&
      (!op.start || m.date >= op.start) &&
      (!op.end || m.date < op.end),
  )
  if (op.type === 'get_unread_messages')
    relevant = relevant.filter((m) => !m.out)
  const cap = windowed ? remaining : limit
  const items = relevant.slice(0, cap)
  const rawIds = raw.messages
    .map((m) => m.id)
    .filter((n) => numericId(n) && (!op.position || n < op.position))
  const floor = rawIds.length ? Math.min(...rawIds) : 0
  const over = relevant.length > items.length
  // Telegram can return a short slice after removing unavailable rows. Probe forward once
  // when the response is partial and the exclusive cursor still advances.
  const scanMore =
    !windowed &&
    floor > minimum + 1 &&
    (!op.start || !scoped.some((m) => m.date < op.start)) &&
    (raw.messages.length >= request.limit ||
      raw.inexact === true ||
      (Number.isInteger(raw.count) && raw.count > raw.messages.length))
  const more = over || scanMore
  return {
    messages: items.map((m) => serialise(m, chat, plan.response_mode)),
    more,
    position: over ? items.at(-1)?.id : floor,
  }
}
