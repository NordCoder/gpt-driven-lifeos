import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWikiIndex,findBacklinks,wikiTargets} from './ui/features/notes/wiki-index.mjs';
import {attachmentId,attachmentMarkdown} from './ui/features/notes/attachment-links.mjs';
import {markdownFilename} from './ui/features/notes/note-export.mjs';
import {analyzeMarkdown} from './ui/features/notes/markdown-analysis.mjs';
import {markdown} from './ui/features/notes/markdown-engine.mjs';
import {queryView} from './ui/app/model/view-queries.mjs';
import {mergeConfirmedRecords} from './ui/app/model/record-cache.mjs';
import {normalizeRoute} from './ui/app/navigation.mjs';
import {noteSpaceRoute} from './ui/features/notes/notes-routes.mjs';

const id=c=>'los_'+c.repeat(32);
const make=(c,title,body='',extra={})=>({id:id(c),kind:'JournalEntry',title,revision:1,data:{body},...extra});
const target=make('a','Target');
const linked=make('b','Linked','[['+target.id+'|Alias]]',{project_id:id('f')});
const code=make('c','Code','`[['+target.id+']]`\n\n~~~text\n[[Target]]\n~~~');
const named=make('d','Named','[[Target]]');
test('plain journal entries skip optional Markdown passes until their markers appear', t => {
  const lexer = t.mock.method(markdown, 'lexer');
  const body = 'Ежедневные записи\n\n'.repeat(25000) + 'Цена $50';
  assert.deepEqual(analyzeMarkdown(body), { formulas: [], diagrams: [] });
  assert.deepEqual(wikiTargets(body), []);
  assert.equal(lexer.mock.callCount(), 0);
  assert.deepEqual(analyzeMarkdown('Сумма $a+b$').formulas.map(item => item.text), ['a+b']);
  assert.deepEqual(wikiTargets('[[Пример]]'), ['Пример']);
  assert.deepEqual(analyzeMarkdown('~~~Mermaid\nflowchart LR\n~~~').diagrams, ['flowchart LR']);
});

test('backlinks use parsed links, do not count code or ambiguous truncated titles',()=>{
 assert.deepEqual(wikiTargets(linked.data.body),[target.id]);
 assert.deepEqual(wikiTargets(code.data.body),[]);
 assert.deepEqual(findBacklinks([target,linked,code,named],target).map(n=>n.id),[linked.id,named.id]);
 assert.deepEqual(findBacklinks([target,linked,code,named],target,true).map(n=>n.id),[linked.id]);
});
test('exact ID links work beyond the bounded note index',async()=>{
 let lists=0;
 const index=createWikiIndex({list:async()=>{lists++;return {items:[linked],partial:true}},request:async(op,args)=>{assert.equal(op,'note_stat');assert.equal(args.id,target.id);return target}});
 assert.equal(await index.resolve(target.id),target);
 assert.equal(lists,0);
 assert.equal(await index.resolve('Linked'),null);
 assert.equal(lists,1);
 assert.equal((await index.suggest('linked'))[0].target,linked.id);
 assert.equal(lists,1);
});
test('wiki titles and suggestions share metadata while backlinks read fresh text', async () => {
  const calls = [];
  let release;
  const titles = new Promise((resolve) => { release = resolve; });
  const index = createWikiIndex({
    list: async (args) => {
      calls.push(args);
      return args.note_index ? titles : { items: [linked, target], partial: false };
    },
  });
  const found = index.resolve('Work/Linked');
  const suggestions = index.suggest('Work');
  await Promise.resolve();
  const backlinks = index.backlinks(target);
  release({ items: [{ ...linked, data: { folder: 'Work' }, body_omitted: true }], partial: false });
  assert.equal((await found).id, linked.id);
  assert.equal((await suggestions)[0].detail, 'Work');
  assert.deepEqual(await backlinks, { items: [linked], partial: false });
  assert.equal((await index.resolve('Linked')).data.body, undefined);
  assert.deepEqual(calls, [
    { kind: 'JournalEntry', note_index: true },
    { kind: 'JournalEntry' },
  ]);
});
test('direct document reads include only the owning vault and keep the selected note',async()=>{
 const route='note:'+target.id;
 assert.equal(normalizeRoute('#'+route),route);
 assert.equal(noteSpaceRoute(linked),'notes:project:'+id('f'));
 assert.equal(noteSpaceRoute(target),'journal');
 const request=async(op,args)=>{assert.equal(op,'get');assert.equal(args.id,target.id);return {record:target}};
 const result=await queryView(route,{request,list:async source=>{
  if(source.kind==='NoteFolder')return {items:[],partial:false};
  assert.deepEqual(source,{kind:'JournalEntry',note_scope:'journal'});
  return {items:[named,linked],partial:true};
 }});
 assert.equal(result.noteSpaceRoute,'journal');
 assert.deepEqual(result.records.JournalEntry,[target,named]);
 assert.equal(result.partial.JournalEntry,true);
 const merge=items=>mergeConfirmedRecords(result.records,items,route,result.noteSpaceRoute).JournalEntry;
 assert.deepEqual(merge([linked]),[target,named]);
 assert.deepEqual(merge([{...target,revision:2,archived_at:'now'}]),[named]);
 assert.deepEqual(merge([code]),[code,target,named]);
 await assert.rejects(queryView(route,{request,list:async()=>({items:[named],partial:false})}),{code:'NOTE_UNAVAILABLE'});
});
test('attachment links and export names are inert and stable; diagram tokens exclude literal code',()=>{
 const file={id:id('e'),name:'File [one].pdf'};
 assert.equal(attachmentId('attachment:'+file.id),file.id);
 assert.equal(attachmentId('attachment:'+file.id+'/bad'),null);
 assert.equal(attachmentId('https://example.invalid'),null);
 assert.equal(attachmentMarkdown(file),'[File  one .pdf](attachment:'+file.id+')');
 assert.equal(markdownFilename('../A:B'),'_A_B.md');
 assert.deepEqual(analyzeMarkdown('~~~mermaid\nflowchart LR\n A-->B\n~~~\n\n`mermaid`\n\n~~~text\nmermaid\n~~~').diagrams,['flowchart LR\n A-->B']);
});
