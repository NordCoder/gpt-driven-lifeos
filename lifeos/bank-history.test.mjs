import test from 'node:test';
import assert from 'node:assert/strict';
import {bankHistory} from './application/bank-history.mjs';
import {parseStatement,previewImport} from './ui/pages/finance/bank-import.mjs';
import {executeLifeOS} from './service.mjs';
import {fixture} from './test-fixture.mjs';

const range={from:'2026-03-01',to:'2026-03-31'};
test('statement import supports quoted cells, debit/credit and exact minor amounts',()=>{
 const rows=parseStatement('Отчет\r\nДата операции;Описание;Сумма;Валюта;Статус\n02.03.2026 10:00;"Кафе; чай";-1 002,15;руб.;Проведена\n03.03.2026;Возврат;20;RUB;OK\n03.03.2026;Отмена;-100;RUB;Отменена');
 assert.equal(rows.skipped,1);
 assert.deepEqual(rows.items.map(r=>[r.title,r.kind,r.data.amount_minor]),[['Кафе; чай','Expense',100215],['Возврат','Income',2000]]);
 const {items,skipped}=parseStatement('date,description,debit,credit,currency\n2026-03-31,A,35,,JPY\n2026-03-30,B,,12,EUR\n2026-02-31,C,,12,EUR\n2026-03-30,D,12,12,EUR');
 assert.equal(skipped,2);
 assert.deepEqual(items.map(i=>i.data.amount_minor),[35,1200]);
 assert.throws(()=>parseStatement('Date,Description,Amount\n2026-01-02,entry,abc'));
});

test('same transaction from overlapping exports replays the original receipt without storing account identifiers',async()=>{
 const f=fixture();
 const batch=parseStatement('Date,Description,Amount,ID\n2026-03-01,Test,-19.95,banka-123').items;
 const [{args}]=await previewImport(batch,'sber',null,{});
 assert.ok(!JSON.stringify(args).includes('banka-123'));
 const {record}=await f.call('create',args);
 assert.equal(record.kind,'Expense');
 const [again]=await previewImport(batch,'sber',null,{Expense:[record]});
 assert.ok(again.possibleDuplicate);
 assert.equal((await f.call('create',again.args)).record.id,record.id);
 const changed=await f.call('create',{...again.args,title:'Changed'});
 assert.equal(changed.error.code,'IDEMPOTENCY_CONFLICT');
 assert.equal((await f.call('list',{kind:'Expense'})).items.length,1);
 const [other]=await previewImport(batch,'alfa',null,{});
 assert.notEqual(other.args.mutation_key,args.mutation_key);
 await assert.rejects(previewImport([...batch,...batch],'sber',null,{}));
});

test('bank history uses the private owner boundary and accepts no provider writes or caller URLs',async()=>{
 const f=fixture();
 assert.equal((await f.call('bank_history',range)).http,503);
 f.env.LIFEOS_ZENMONEY_TOKEN='fixture-only';
 assert.equal((await f.call('bank_history',range,{headers:{'oai-authenticated-user-id':'foreign'}})).http,401);
 assert.equal((await f.call('bank_history',{...range,url:'https://invalid.invalid'})).http,400);
 assert.equal((await f.call('bank_history',{...range,transaction:[]})).http,400);
 const rejected=await executeLifeOS({request:f.req('bank_history',range),env:f.env,channel:'mcp',operation:'bank_history',loadArgs:()=>assert.fail()});
 assert.equal(rejected.error.code,'UNSUPPORTED_OPERATION');
 const row={id:'synthetic',outcome:5.75,income:0,outcomeInstrument:1,date:'2026-03-28',payee:'Cafe',comment:'hidden'};
 const result=await bankHistory(f.env,range,async(url,init)=>{
   assert.equal(url,'https://api.zenmoney.ru/v8/diff/');
   assert.equal(init.redirect,'error');
   assert.deepEqual(Object.keys(JSON.parse(init.body)).sort(),['currentClientTimestamp','serverTimestamp']);
   return Response.json({instrument:[{id:1,shortTitle:'RUB'}],transaction:[row,{...row,deleted:true},{...row,hold:true},{...row,income:1},{...row,date:'2026-04-01'}]});
 });
 assert.equal(result.value.items.length,1);
 assert.equal(result.value.items[0].data.amount_minor,575);
 assert.ok(!JSON.stringify(result).includes('hidden'));
 assert.equal((await f.call('list',{kind:'Expense'})).items.length,0);
});
