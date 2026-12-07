import Long from 'long'
import {failure,mapError} from '../service/errors.mjs'
export const CATALOG_PAGE_SIZE=100
export const MAX_CATALOG_RPCS=12
export const MAX_CATALOG_CHATS=1200
const idOK=n=>Number.isSafeInteger(n)&&n>0
export function rawPeerKey(p){
 if(p?._==='peerUser'&&idOK(p.userId))return `user:${p.userId}`
 if(p?._==='peerChat'&&idOK(p.chatId))return `group:${p.chatId}`
 if(p?._==='peerChannel'&&idOK(p.channelId))return `channel:${p.channelId}`
}
function entityKey(e){
 if(!idOK(e?.id))return
 if(['user','userEmpty'].includes(e._))return `user:${e.id}`
 if(['chat','chatEmpty','chatForbidden'].includes(e._))return `group:${e.id}`
 if(['channel','channelForbidden'].includes(e._))return `channel:${e.id}`
}
function inputPeer(e,selfId){
 if(!idOK(e?.id))return null
 if(e._==='chat'||e._==='chatForbidden')return {_:'inputPeerChat',chatId:e.id}
 if(e._==='user'&&e.id===selfId)return {_:'inputPeerSelf'}
 if(e.min||!Long.isLong(e.accessHash)||e.accessHash.isZero())return null
 if(e._==='channel'||e._==='channelForbidden')return {_:'inputPeerChannel',channelId:e.id,accessHash:e.accessHash}
 if(e._==='user')return {_:'inputPeerUser',userId:e.id,accessHash:e.accessHash}
 return null
}
function safeName(e,id){const t=e?.title??[e?.firstName,e?.lastName].filter(x=>typeof x==='string').join(' ');return (typeof t==='string'&&t.trim()?t:id).slice(0,128)}
function makeChat(d,e,selfId,folder){
 const key=rawPeerKey(d.peer)
 if(!key)return null
 const self=key===`user:${selfId}`
 if(e?.self===true&&!self)throw failure('UNSAFE_SESSION_STATE')
 let kind='unknown'
 if(self)kind='saved'
 else if(e?._==='user')kind=e.bot?'bot':'private'
 else if(e?._==='chat')kind='group'
 else if(e?._==='channel')kind=e.megagroup||e.gigagroup?'supergroup':e.broadcast?'channel':'unknown'
 const peer=inputPeer(e,selfId)
 const supported=Boolean(peer&&kind!=='unknown'&&!e?.deleted&&!e?.min&&!e?.left&&!e?.deactivated&&!e?.migratedTo&&!e?.noforwards)
 return {chat_id:self?`saved:${selfId}`:key,title:self?'Saved Messages':safeName(e,key),kind,
  username:typeof e?.username==='string'?e.username.slice(0,64):null,archived:folder===1,supported:supported&&(d.folderId===undefined||d.folderId===folder),peer,raw_key:key,migrated_from:[],migration_review:false}
}
function rememberGroup(groups,e){if(e?._==='chat'&&idOK(e.id)){const key=`group:${e.id}`,old=groups.get(key);groups.set(key,old?.migratedTo&&!e.migratedTo?old:e)}}
function applyMigration(chats,groups,policy){
 const deniedMissing=Object.entries(policy.permissions).some(([id,v])=>id.startsWith('group:')&&v==='deny'&&!groups.has(id))
 const targets=new Map()
 for(const [id,e] of groups){const target=e.migratedTo?.channelId;if(idOK(target)){const key=`channel:${target}`;if(!targets.has(key))targets.set(key,[]);targets.get(key).push(id)}}
 for(const chat of chats.values())if(chat.kind==='supergroup'){
  chat.migrated_from=targets.get(chat.chat_id)??[]
  chat.migration_review=deniedMissing||policy.categories.group==='deny'
 }
}
// All dialog enumeration is request-local, on the same serialized session as reads.
// A bounded catalog must either finish both folders or return an explicit error.
export async function collectCatalog({call,selfId,policy,maxRpcs=MAX_CATALOG_RPCS}){
 if(!idOK(selfId))throw failure('UNSAFE_SESSION_STATE')
 const chats=new Map(),groups=new Map();let calls=0
 async function rpc(body){if(calls>=maxRpcs)throw failure('RESPONSE_LIMIT');calls++;return call(body)}
 for(const folder of [0,1]){
  let first=true,offsetId=0,offsetDate=0,offsetPeer={_:'inputPeerEmpty'},lastCursor=''
  for(;;){
   const r=await rpc({_:'messages.getDialogs',folderId:folder,excludePinned:!first,offsetDate,offsetId,offsetPeer,limit:CATALOG_PAGE_SIZE,hash:Long.ZERO})
   if(!['messages.dialogs','messages.dialogsSlice'].includes(r?._)||!Array.isArray(r.dialogs)||!Array.isArray(r.messages)||!Array.isArray(r.chats)||!Array.isArray(r.users))throw failure('INTERNAL_ERROR')
   const entities=new Map()
   for(const e of [...r.chats,...r.users]){const k=entityKey(e);if(k)entities.set(k,e);rememberGroup(groups,e)}
   const dialogs=r.dialogs.filter(d=>d?._==='dialog')
   for(const d of dialogs){
    const chat=makeChat(d,entities.get(rawPeerKey(d.peer)),selfId,folder);if(!chat)continue
    const old=chats.get(chat.chat_id)
    if(old&&old.archived!==chat.archived){old.supported=false;continue}
    if(!old)chats.set(chat.chat_id,chat)
    if(chats.size>MAX_CATALOG_CHATS)throw failure('RESPONSE_LIMIT')
   }
   if(r._==='messages.dialogs'||r.dialogs.length===0)break
   // Offset uses the top message's date, not a nonexistent dialog.date.
   // Pinned entries are included on the first page, then excluded to avoid loops.
   const nonPinned=dialogs.filter(d=>!d.pinned)
   if(first&&!nonPinned.length){first=false;continue}
   let next
   for(const d of [...nonPinned].reverse()){
    const key=rawPeerKey(d.peer),e=entities.get(key),p=inputPeer(e,selfId)
    const top=r.messages.find(m=>m.id===d.topMessage&&rawPeerKey(m.peerId)===key&&idOK(m.date))
    if(p&&top&&idOK(d.topMessage)){next={id:d.topMessage,date:top.date,peer:p,key};break}
   }
   // Do not assume a short slice is complete if the server still reports more entries.
   if(!next){if(r.dialogs.length<CATALOG_PAGE_SIZE&&Number.isInteger(r.count)&&r.count<=dialogs.length)break;throw failure('RESPONSE_LIMIT')}
   const cursor=`${next.key}/${next.id}/${next.date}`
   if(cursor===lastCursor)throw failure('RESPONSE_LIMIT')
   lastCursor=cursor;offsetId=next.id;offsetDate=next.date;offsetPeer=next.peer;first=false
  }
 }
 // An explicitly excluded basic group may disappear from the dialog list after migration.
 // Ask Telegram for missing predecessors (metadata only); unresolved ones fail closed for inherited supergroups.
 const missing=Object.entries(policy.permissions).filter(([id,v])=>v==='deny'&&id.startsWith('group:')&&!groups.has(id)).map(([id])=>Number(id.slice(6)))
 if([...chats.values()].some(c=>c.kind==='supergroup')){
  for(let i=0;i<missing.length&&calls<maxRpcs;i+=100){
   const ids=missing.slice(i,i+100);let r
   try{r=await rpc({_:'messages.getChats',id:ids})}catch(e){if(['CHAT_NOT_FOUND','ACCESS_DENIED'].includes(mapError(e).code))continue;throw e}
   if(!['messages.chats','messages.chatsSlice'].includes(r?._)||!Array.isArray(r.chats))throw failure('INTERNAL_ERROR')
   for(const e of r.chats)if(ids.includes(e.id))rememberGroup(groups,e)
  }
 }
 applyMigration(chats,groups,policy)
 return {chats:[...chats.values()],catalog_rpcs:calls,migration_checked_group_ids:[...groups.keys()]}
}
export function publicChat(chat){
 const {chat_id,title,kind,username,archived,supported,migrated_from,migration_review}=chat
 return {chat_id,title,kind,username,archived,supported,migrated_from,migration_review}
}
