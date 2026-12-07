import {TelegramClient} from '@mtcute/node'
import {MemoryStorage} from '@mtcute/core'
import {createInterface} from 'node:readline/promises'
import {Writable} from 'node:stream'
import {writeFile,readFile,mkdir} from 'node:fs/promises'
async function main(){
  const [action,file]=process.argv.slice(2)
  if(!['login','chats'].includes(action)||!file||!/^[a-zA-Z0-9_-]+$/.test(file)||!process.stdin.isTTY) throw Error()
  const destination='.private/'+file+'.session'
  await mkdir('.private',{recursive:true,mode:0o700})
  const silent=new Writable({write(chunk,enc,done){done()}})
  const terminal=createInterface({input:process.stdin,output:silent,terminal:true})
  const ask=async label=>{process.stderr.write(label+' > '); const v=await terminal.question(''); process.stderr.write('\n'); return v}
  let client,session,allow
  try{
    client=new TelegramClient({apiId:Number(await ask('api_id')),apiHash:await ask('api_hash'),storage:new MemoryStorage(),disableUpdates:true,logLevel:-1})
    if(action==='login'){
      await client.start({phone:()=>ask('Phone'),code:()=>ask('Code'),password:()=>ask('2FA')})
      await client.getMe()
      session=await client.exportSession()
    }else{
      await client.importSession((await readFile(destination,'utf8')).trim())
      allow=[]
      for await(const d of client.iterDialogs()){
        const p=d.peer.raw
        if(!['channel','chat'].includes(p._)||!Number.isSafeInteger(p.id)) continue
        process.stderr.write(JSON.stringify([String(p.id),p.title])+'\n')
        if(await ask('Include? type yes')!=='yes') continue
        allow.push({id:String(p.id),title:p.title,kind:p._==='chat'?'group':p.megagroup?'supergroup':'channel',...(p._==='channel'&&{access_hash:p.accessHash.toString()})})
      }
    }
  }finally{terminal.close();await client?.destroy()}
  await writeFile(action==='login'?destination:destination+'.allowlist',session??JSON.stringify(allow),{mode:0o600,flag:'wx'})
}
main().catch(()=>{console.error('Operation failed. Check terminal, credentials and destination.');process.exitCode=1})
