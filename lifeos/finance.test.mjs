import test from 'node:test';
import assert from 'node:assert/strict';
import { financeKinds, planTypes, nextMonthlyDate } from './domain/finance.mjs';
import { validateData } from './schema.mjs';
import { financeGroups } from './ui/pages/finance/finance-model.mjs';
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
