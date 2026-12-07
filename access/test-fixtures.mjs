import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import Long from 'long'
import {migrateStatic,updatePolicy} from './policy.mjs'
export function dbBinding(sqlite,{before=async()=>{}}={}){
 function statement(sql,args=[]){return {bind(...values){return statement(sql,values)},async first(){await before(sql,'first');return sqlite.prepare(sql).get(...args)??null},async run(){await before(sql,'run');const r=sqlite.prepare(sql).run(...args);return {success:true,meta:{changes:Number(r.changes)}}},async all(){await before(sql,'all');return {success:true,results:sqlite.prepare(sql).all(...args)}}}}
 return {prepare:sql=>statement(sql)}
}
export function setup(){
 const sqlite=new DatabaseSync(':memory:');for(const file of ['0001_coordinator.sql','0002_access_policy.sql'])sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'))
 const env={TELEGRAM_COORDINATOR:dbBinding(sqlite,{before:()=>new Promise(r=>setImmediate(r))}),TELEGRAM_MODE:'coordinated',TELEGRAM_GENERATION:'1',TELEGRAM_OWNER_ID:'owner-fixture',TELEGRAM_SITES_INGRESS:'accepted-private-dispatch-risk',TELEGRAM_API_ID:'1',TELEGRAM_API_HASH:'a'.repeat(32),TELEGRAM_SESSION:'synthetic-fixture-only',TELEGRAM_ALLOWLIST:'[]'}
 return {sqlite,env}
}
export async function activate(env,{mode='denylist',categories={},legacy='[]',selfId=99}={}){const initial=await migrateStatic(env,legacy,1);return updatePolicy(env,{revision:initial.policy.revision,mode,enabled:true,categories,confirm:true},selfId)}
export const group=(id,title='Group '+id)=>({_:'chat',id,title})
export const channel=(id,title='Channel '+id,extra={})=>({_:'channel',id,title,broadcast:true,accessHash:Long.fromString('-1234567890123456789'),...extra})
export const user=(id,name='User '+id,extra={})=>({_:'user',id,firstName:name,accessHash:Long.fromString('987654321012345678'),...extra})
export const keyForEntity=e=>e._==='user'?{_:'peerUser',userId:e.id}:e._==='chat'?{_:'peerChat',chatId:e.id}:{_:'peerChannel',channelId:e.id}
export const message=(id,peerId,extra={})=>({_:'message',id,date:1760000000+id,peerId,message:'fixture message '+id,...extra})
export function dialogs(entities,{folder=0,slice=false,count=entities.length,extraDialogs=[]}={}){
 const ds=entities.map((e,i)=>({_:'dialog',peer:keyForEntity(e),topMessage:100+i,pinned:false,folderId:folder,readInboxMaxId:1,unreadCount:2}))
 return {_:`messages.dialogs${slice?'Slice':''}`,count,dialogs:[...ds,...extraDialogs],messages:ds.map(d=>message(d.topMessage,d.peer,{message:'CATALOG_CANARY_DO_NOT_LEAK'})),chats:entities.filter(e=>e._!=='user'),users:entities.filter(e=>e._==='user')}
}
export const op=(type,chat_id,fields={})=>({operation_id:'op1',type,...(chat_id&&{chat_id}),...fields})
export const args=(type,chat_id,fields={})=>({operations:[op(type,chat_id,fields)]})
export function clientFixture({main=[],archive=[],selfId=99,onRpc,close=true,oldGroups=[]}={}){
 const requests=[],events=[]
 const factory=()=>({selfId,async open(){events.push('open')},async close(){events.push('close');return close},async rpc(r,s){requests.push(r);if(onRpc){const v=await onRpc(r,s);if(v!==undefined)return v}if(r._==='messages.getDialogs')return dialogs(r.folderId===1?archive:main,{folder:r.folderId});if(r._==='messages.getChats')return {_:'messages.chats',chats:oldGroups.filter(x=>r.id.includes(x.id))};let peer=r.peer;if(r._==='channels.getMessages')peer={_:'inputPeerChannel',...r.channel};if(r._==='messages.getPeerDialogs')peer=r.peers[0].peer;const key=peer?._==='inputPeerSelf'?{_:'peerUser',userId:selfId}:peer?.channelId?{_:'peerChannel',channelId:peer.channelId}:peer?.chatId?{_:'peerChat',chatId:peer.chatId}:{_:'peerUser',userId:peer?.userId};if(r._==='messages.getPeerDialogs')return {dialogs:[{_:'dialog',peer:key,topMessage:20,readInboxMaxId:1,unreadCount:3}]};const id=r._==='channels.getMessages'?r.id[0].id:r.addOffset===-1?r.offsetId:20;return {_:'messages.messages',messages:[message(id,key)]}}})
 return {factory,requests,events}
}
