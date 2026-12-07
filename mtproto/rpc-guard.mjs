import Long from 'long'
import {failure} from '../service/errors.mjs'
const int=(v,lo=0,hi=2147483647)=>Number.isInteger(v)&&v>=lo&&v<=hi
const id=v=>Number.isSafeInteger(v)&&v>0
const exact=(v,required,optional=[])=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k))
const zero=v=>Long.isLong(v)&&v.isZero()
const hash=v=>Long.isLong(v)&&!v.isZero()
function peer(v,empty=false){
 switch(v?._){
  case 'inputPeerEmpty':return empty&&exact(v,['_'])
  case 'inputPeerSelf':return exact(v,['_'])
  case 'inputPeerChat':return exact(v,['_','chatId'])&&id(v.chatId)
  case 'inputPeerChannel':return exact(v,['_','channelId','accessHash'])&&id(v.channelId)&&hash(v.accessHash)
  case 'inputPeerUser':return exact(v,['_','userId','accessHash'])&&id(v.userId)&&hash(v.accessHash)
  default:return false
 }
}
const windowKeys=['_','peer','offsetId','offsetDate','addOffset','limit','maxId','minId','hash']
function window(v){return peer(v.peer)&&int(v.offsetId)&&int(v.offsetDate)&&int(v.addOffset,-100,100)&&int(v.limit,1,100)&&int(v.maxId)&&int(v.minId)&&zero(v.hash)}
export function assertReadRpc(r,probe=false){
 let ok=false
 if(probe)ok=r?._==='help.getConfig'&&exact(r,['_'])
 else switch(r?._){
  case 'messages.getDialogs':ok=exact(r,['_','folderId','excludePinned','offsetDate','offsetId','offsetPeer','limit','hash'])&&[0,1].includes(r.folderId)&&typeof r.excludePinned==='boolean'&&int(r.offsetDate)&&int(r.offsetId)&&peer(r.offsetPeer,true)&&int(r.limit,1,100)&&zero(r.hash);break
  case 'messages.getChats':ok=exact(r,['_','id'])&&Array.isArray(r.id)&&r.id.length>=1&&r.id.length<=100&&r.id.every(id);break
  case 'messages.getHistory':ok=exact(r,windowKeys)&&window(r);break
  case 'messages.getReplies':ok=exact(r,[...windowKeys,'msgId'])&&window(r)&&r.peer._==='inputPeerChannel'&&int(r.msgId,1);break
  case 'messages.search':ok=exact(r,['_','peer','q','filter','minDate','maxDate','offsetId','addOffset','limit','maxId','minId','hash'])&&peer(r.peer)&&typeof r.q==='string'&&r.q.trim().length>0&&r.q.length<=160&&exact(r.filter,['_'])&&r.filter._==='inputMessagesFilterEmpty'&&int(r.minDate)&&int(r.maxDate)&&int(r.offsetId)&&int(r.addOffset,-100,100)&&int(r.limit,1,100)&&int(r.maxId)&&int(r.minId)&&zero(r.hash);break
  case 'channels.getMessages':ok=exact(r,['_','channel','id'])&&exact(r.channel,['_','channelId','accessHash'])&&r.channel._==='inputChannel'&&id(r.channel.channelId)&&hash(r.channel.accessHash)&&Array.isArray(r.id)&&r.id.length===1&&exact(r.id[0],['_','id'])&&r.id[0]._==='inputMessageID'&&int(r.id[0].id,1);break
  case 'messages.getPeerDialogs':ok=exact(r,['_','peers'])&&Array.isArray(r.peers)&&r.peers.length===1&&exact(r.peers[0],['_','peer'])&&r.peers[0]._==='inputDialogPeer'&&peer(r.peers[0].peer);break
 }
 if(!ok)throw failure('UNSUPPORTED_OPERATION')
}
