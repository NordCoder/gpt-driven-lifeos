import { fail } from '../schema.mjs';
import { majorToMinor } from '../ui/config.mjs';
import { civilDay } from '../ui/entities/task/intent/calendar.mjs';

const endpoint='https://api.zenmoney.ru/v8/diff/';
const limit=8*1024*1024;

function validDate(value) {
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && civilDay(...value.split('-').map(Number))===value;
}

// Only the owner's explicit web request can read this provider. Neither the
// destination nor any sync mutations are accepted from the browser.
export async function bankHistory(env,args,request=fetch) {
  const token=env.LIFEOS_ZENMONEY_TOKEN;
  if (!token) throw fail('NOT_CONFIGURED');
  if (!args || Object.keys(args).some(key=>!['from','to'].includes(key)) ||
      !validDate(args.from)||!validDate(args.to)||args.from>args.to) throw fail('INVALID_ARGUMENT');
  let payload;
  try {
    const response=await request(endpoint,{
      method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{'content-type':'application/json',authorization:'Bearer '+token},
      body:JSON.stringify({currentClientTimestamp:Math.floor(Date.now()/1000),serverTimestamp:0})
    });
    if(!response.ok||!response.body)throw Error();
    const reader=response.body.getReader();
    const decoder=new TextDecoder('utf-8',{fatal:true});
    let bytes=0,text='';
    for (;;) {
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.length;
      if(bytes>limit){void reader.cancel().catch(()=>{});throw fail('LIMIT_EXCEEDED');}
      text+=decoder.decode(value,{stream:true});
    }
    payload=JSON.parse(text+decoder.decode());
    if(!Array.isArray(payload?.transaction)||!Array.isArray(payload.instrument))throw Error();
  } catch(error) {
    throw fail(error.lifeosCode==='LIMIT_EXCEEDED'?'LIMIT_EXCEEDED':'PROVIDER_UNAVAILABLE');
  }
  const codes=new Map(payload.instrument.map(item=>[item.id,item.shortTitle]));
  const items=[];
  let skipped=0;
  for(const row of payload.transaction){
    if (!row||row.deleted||row.hold||row.date<args.from||row.date>args.to) continue;
    // Transfers have both sides populated. Never turn a transfer into spending.
    const expense=row.outcome>0&&row.income===0;
    const income=row.income>0&&row.outcome===0;
    const currency=codes.get(expense?row.outcomeInstrument:row.incomeInstrument);
    const price=expense?row.outcome:row.income;
    if(!(expense||income)||typeof row.id!=='string'||!row.id||row.id.length>100||
        !validDate(row.date)||!Number.isFinite(price)){skipped++;continue;}
    let amount_minor;
    try{amount_minor=majorToMinor(String(price),currency);}catch{skipped++;continue;}
    if(items.length>=500) throw fail('LIMIT_EXCEEDED');
    const kind=expense?'Expense':'Income';
    const title=typeof row.payee==='string'?row.payee.trim().slice(0,200):'';
    items.push({reference:row.id,kind,title:title||kind,data:{date:row.date,amount_minor,currency}});
  }
  return {value:{items,skipped},resultCount:items.length};
}
