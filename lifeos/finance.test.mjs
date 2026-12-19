import test from 'node:test';
import assert from 'node:assert/strict';
import { financeKinds, planTypes, nextMonthlyDate } from './domain/finance.mjs';
import { validateData } from './schema.mjs';
import { balanceAmount, balanceEntry, balanceTitle } from './ui/pages/finance/balance.mjs';
import { financeGroups, historyEntries } from './ui/pages/finance/finance-model.mjs';
import { moneyFormat, majorToMinor, minorToMajorInput } from './ui/config.mjs';
import { resolveEditorContext } from './ui/features/record-editor/record-context.mjs';
import { queryView } from './ui/app/model/view-queries.mjs';
import { searchKinds } from './ui/features/workspace-search/search-model.mjs';
import { archiveKinds } from './ui/pages/archive/archive-model.mjs';

const amount = { amount_minor: 1250, currency: 'EUR' };
const today = '2026-02-28';

test('currency edits keep the exact face value and never round away fractional units', () => {
  assert.equal(majorToMinor(minorToMajorInput(4200, 'USD'), 'JPY'), 42);
  assert.equal(majorToMinor(minorToMajorInput(12340, 'KWD'), 'EUR'), 1234);
  assert.throws(() => majorToMinor('42.01', 'JPY'));
  assert.throws(() => majorToMinor('12.3410', 'EUR'));
  for (const sign of [-1, 1]) {
    const formatted = moneyFormat(sign * Number.MAX_SAFE_INTEGER, 'RUB');
    assert.equal(formatted.replace(/[^0-9-]/g, ''), String(sign * Number.MAX_SAFE_INTEGER));
  }
});

test('currency formatting never mixes precision across ledger rows and editor values', () => {
  const cases = [['JPY', '1250'], ['RUB', '12.50'], ['KWD', '1.250'], ['CLF', '0.1250']];
  for (const [currency, expected] of [...cases, ...cases.toReversed()]) {
    const format = new Intl.NumberFormat('ru-RU', { style: 'currency', currency });
    assert.equal(minorToMajorInput(1250, currency), expected);
    assert.equal(moneyFormat(-1250, currency), format.format('-' + expected));
    assert.equal(majorToMinor(expected, currency), 1250);
  }
  assert.equal(moneyFormat(1250, 'rub'), '—');
  assert.throws(() => majorToMinor('1', 'rub'));
});

test('history orders all matching records before slicing and keeps bank ties stable', () => {
  const operation = (title, date, created_at) => ({ title, data: { date }, created_at });
  const a = operation('A', '2026-03-01', '2026-04-04');
  const b = operation('B', '2026-03-02', '2026-04-03');
  const c = operation('C', '2026-03-02', '2026-04-05');
  const hidden = { ...a, archived_at: '2026-04-06' };
  const rows = [a, b, hidden, c];
  assert.deepEqual(historyEntries(rows, ''), [c, b, a]);
  assert.deepEqual(historyEntries(rows, ' b '), [b]);
  assert.deepEqual(rows, [a, b, hidden, c]);
  const bank = ['D', 'E'].map(title => operation(title, '2026-03-03'));
  assert.deepEqual(historyEntries(bank, ''), bank);
});

test('monthly dates retain the original anchor through leap days, short months and New Year', () => {
  const start = '2024-01-31';
  for (const [now, expected] of [
    ['2023-12-01', start], ['2024-02-12', '2024-02-29'], ['2024-02-29', '2024-02-29'],
    ['2024-03-01', '2024-03-31'], ['2026-02-27', today], ['2026-04-30','2026-04-30'],
  ]) assert.equal(nextMonthlyDate(start,now),expected);
  assert.equal(nextMonthlyDate('2026-10-15','2026-12-16'),'2027-01-15');
});

test('plan dates are required only for monthly payments and follow the existing money validation', () => {
  const check = changes => validateData('FinancePlan', { ...amount, plan_type:'i_owe', ...changes });
  for (const plan_type of ['i_owe','owed_to_me']) check({plan_type,closed:true});
  for (const plan_type of ['monthly_income','monthly_expense']) {
    assert.throws(()=>check({plan_type}),{field:'date'});
    check({plan_type,date:today});
  }
  for(const entry of [{plan_type:null},{plan_type:'other'},{amount_minor:0},{amount_minor:3.3},
    {date:'2026-02-29'},{currency:'eu'},{closed:'yes'}]) assert.throws(()=>check(entry));
});

test('estimated balance is a signed metric and is never inferred from transactions', async () => {
  const metric = {kind:'Metric', id:'previous', title:balanceTitle, data:{unit:'RUB',value:-12.34}};
  const scoped = {...metric, id:'local', area_id:'area', data:{unit:'JPY',value:0}};
  const unrelated = {...metric, title:balanceTitle+' last year'};
  const records = [scoped, unrelated, metric];
  assert.equal(balanceEntry(records).label, moneyFormat(-1234,'RUB'));
  assert.equal(balanceEntry(records,'area').label, moneyFormat(0,'JPY'));
  assert.equal(balanceEntry(records,'other').label, '—');
  assert.equal(balanceEntry([...records,{...metric,id:'duplicate'}]).conflict,true);
  assert.equal(balanceEntry([{...metric,archived_at:today}]).createKey,'balance_previous');
  assert.equal(balanceAmount('−1 200,01','USD').value,-1200.01);
  assert.throws(()=>balanceAmount('1.01','JPY'));
  assert.throws(()=>balanceAmount('','RUB'));
  assert.throws(()=>balanceAmount('2.015','USD'));
  const view = await queryView('finance',{list:async source => {
    if(source.kind==='Metric') {
      assert.equal(source.query,balanceTitle);
      assert.equal(source.include_archived,true);
      throw Error('unavailable');
    }
    return {items:[{kind:source.kind}],partial:false};
  }});
  assert.equal(view.records.Income.length,1);
  assert.equal(balanceEntry(view.records.Metric),null);
});

test('actuals, monthly plans and both debt directions have independent totals per currency', () => {
  const row = (title, data) => ({ title, data:{...amount,date:today,...data} });
  const records = {
    Income:[row('Refund',{})],Expense:[row('Tickets',{})],
    FinancePlan: [
      ...planTypes.map(plan_type=>row(plan_type,{plan_type})),
      row('Salary',{plan_type:'monthly_income',currency:'USD'}),
      row('Second',{plan_type:'monthly_income'}),
      row('Closed',{plan_type:'monthly_income',closed:true}),
      row('No due date',{plan_type:'i_owe',date:null}),
      row('Due yesterday',{plan_type:'i_owe',date:'2026-02-27'}),
      row('Returned',{plan_type:'i_owe',closed:true}),
      {...row('Gone',{plan_type:'owed_to_me'}),archived_at:'2026-02-10'},
    ],
  };
  const groups=financeGroups(records,{},'',today);
  assert.equal(groups.length,6);
  for (const group of groups) {
    if (group.type==='monthly_income') {
      assert.deepEqual(group.totals,[moneyFormat(2500,'EUR'),moneyFormat(1250,'USD')]);
    } else if (group.type==='i_owe') {
      assert.equal(group.items[0].overdue,true);
      assert.equal(group.items.at(-1).detail,'Settled');
      assert.deepEqual(group.totals,[moneyFormat(3750,'EUR')]);
    } else {
      assert.equal(group.items.length,1);
      assert.deepEqual(group.totals,[moneyFormat(1250,'EUR')]);
    }
  }
  assert.deepEqual(financeGroups(records,{FinancePlan:true},'',today)[0].totals,[]);
  assert.deepEqual(financeGroups(records,{},'salary',today)[0].totals,[moneyFormat(1250,'USD')]);
});

test('finance keeps area ownership through discovery, Quick Add, archive and search',async()=>{
  const area={kind:'Area',id:'los_'+'3'.repeat(32),title:'Renamed',data:{}};
  const calls=[];
  const view=await queryView('area:'+area.id,{
    request:async()=>({record:area}),
    list:async source=>{
      calls.push(source);
      return {items:source.kind==='FinancePlan'?[{kind:'FinancePlan',area_id:area.id}]:[],partial:false};
    },
  });
  assert.equal(view.areaMode,'finance');
  for(const kind of financeKinds){
    assert.ok(searchKinds.includes(kind) && archiveKinds.includes(kind));
    assert.equal(calls.filter(s=>s.kind===kind && s.area_id===area.id).length,1);
  }
  for(const plan_type of planTypes){
    const {defaults}=resolveEditorContext({kind:'FinancePlan',active:'area:'+area.id,selectedArea:area,
      defaults:{data:{plan_type,currency:'EUR'}},now:new Date(2026,1,28,12)});
    assert.equal(defaults.area_id,area.id);
    assert.equal(defaults.data.currency,'EUR');
    assert.equal(defaults.data.date,plan_type.startsWith('monthly')?today:undefined);
  }
});

import {financeDraft, financeIntent} from './ui/pages/finance/finance-intent.mjs';

const reference={now:'2026-02-01T10:00:00Z',zone:'Europe/Moscow'};
test('money input extracts one price, separates intervals and leaves unrelated numbers untouched',()=>{
  for (const [text,title,price,code] of [
    ['Кофе 250','Кофе','250',undefined],['Подписка $9.99','Подписка','9.99','USD'],
    ['Билет 1 200,50 ₽','Билет','1200,50','RUB'],['25 евро такси','такси','25','EUR'],
    ['Кофе 250 каждую пятницу','Кофе','250',undefined],['Связь раз в 2 недели 200','Связь','200',undefined],
    ['каждые 2 недели зарплата 75000','зарплата','75000',undefined],
    ['раз в месяц 2499 руб Яндекс','Яндекс','2499','RUB'],
    ['каждое 5 число 500 руб кино','кино','500','RUB'],
    ['Отель 25.04.2026','Отель 25.04.2026',undefined,undefined],['iPhone 16 за 700 USD','iPhone 16 за','700','USD'],
    ['Два 5 и 3','Два 5 и 3',undefined,undefined],['Квартплата каждые 2 недели','Квартплата',undefined,undefined],
  ]) {
    const parsed=financeIntent(text,reference,true);
    assert.deepEqual([parsed.title,parsed.amount,parsed.currency],[title,price,code],text);
  }
  const input={title:'Клуб 30 EUR каждые 2 недели',data:{currency:'RUB',date:'2026-02-01',plan_type:'monthly_expense'},initial:{},manual:{},reference,phrase:null};
  const {values}=financeDraft(input);
  assert.equal(values.recurrence.interval,2);
  assert.equal(values.recurrence.unit,'week');
  assert.equal(values.currency,'EUR');
  const override=financeDraft({...input,manual:{currency:true,amount_minor:true,date:true},data:{...input.data,date:'2026-02-05',amount_minor:'15'},phrase:'every year'});
  assert.equal(override.values.amount_minor,'15');
  assert.equal(override.values.currency,'RUB');
  assert.equal(override.values.recurrence.anchor,'2026-02-05');
  assert.equal(override.values.recurrence.unit,'year');
  assert.ok(financeDraft({...input,phrase:'every potato'}).issue);
  assert.ok(financeIntent('Платёж каждый месяц 32 числа',reference,true).issue);
  const model=financeDraft({...input,title:'PlayStation 5',manual:{amount_minor:true},data:{amount_minor:'1000',currency:'RUB'}});
  assert.equal(model.name,'PlayStation 5');
  assert.equal(model.values.amount_minor,'1000');
});

test('both recurring directions use the task calendar, never add incompatible amounts or create actuals',()=>{
  for (const plan_type of ['monthly_income','monthly_expense']) {
    const {rule}=financeIntent('Обед 500 каждый понедельник',reference,true);
    const data={...amount,plan_type,date:rule.anchor,recurrence:rule};
    validateData('FinancePlan',data);
    for(const bad of [{plan_type:'i_owe'},{date:'2026-05-01'},{recurrence:{...rule,basis:'completion'}},{recurrence:{...rule,interval:0}}])
      assert.throws(()=>validateData('FinancePlan',{...data,...bad}),{field:'recurrence'});
    const groups=financeGroups({FinancePlan:[{title:'Lunch',data}]},{},'','2026-02-03');
    const group=groups.find(g=>g.type===plan_type);
    assert.equal(group.items[0].due,'2026-02-09');
    assert.deepEqual(group.totals,[]);
    assert.equal(groups.flatMap(g=>g.items).length,1);
    const expired=financeGroups({FinancePlan:[{title:'Lunch',data:{...data,recurrence:{...rule,until:'2026-02-02'}}}]},{},'','2026-02-03');
    assert.match(expired.find(g=>g.type===plan_type).items[0].detail,/Ended/);
  }
});
