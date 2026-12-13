import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWikiIndex,findBacklinks,wikiTargets} from './ui/features/notes/wiki-index.mjs';
import {attachmentId,attachmentMarkdown} from './ui/features/notes/attachment-links.mjs';
import {markdownFilename} from './ui/features/notes/note-export.mjs';
import {diagramSources} from './ui/features/notes/diagram-sources.mjs';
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
test('backlinks use parsed links, do not count code or ambiguous truncated titles',()=>{
 assert.deepEqual(wikiTargets(linked.data.body),[target.id]);
 assert.deepEqual(wikiTargets(code.data.body),[]);
 assert.deepEqual(findBacklinks([target,linked,code,named],target).map(n=>n.id),[linked.id,named.id]);
 assert.deepEqual(findBacklinks([target,linked,code,named],target,true).map(n=>n.id),[linked.id]);
});
test('exact ID links work beyond the bounded note index',async()=>{
 let lists=0;
 const index=createWikiIndex({list:async()=>{lists++;return {items:[linked],partial:true}},request:async(op,args)=>{assert.equal(op,'get');assert.equal(args.id,target.id);return {record:target}}});
 assert.equal(await index.resolve(target.id),target);
 assert.equal(lists,0);
 assert.equal(await index.resolve('Linked'),null);
 assert.equal(lists,1);
 assert.equal((await index.suggest('linked'))[0].target,linked.id);
 assert.equal(lists,1);
});
test('standalone document reads and cache updates cannot introduce another note',async()=>{
 const route='note:'+target.id;
 assert.equal(normalizeRoute('#'+route),route);
 assert.equal(noteSpaceRoute(linked),'notes:project:'+id('f'));
 assert.equal(noteSpaceRoute(target),'journal');
 const result=await queryView(route,{request:async(op,args)=>{assert.equal(op,'get');assert.equal(args.id,target.id);return {record:target}},list:()=>assert.fail('standalone must not list')});
 assert.deepEqual(result.records.JournalEntry,[target]);
 assert.deepEqual(mergeConfirmedRecords(result.records,[linked],route).JournalEntry,[target]);
 assert.deepEqual(mergeConfirmedRecords(result.records,[{...target,revision:2,archived_at:'now'}],route).JournalEntry,[]);
});
test('attachment links and export names are inert and stable; diagram tokens exclude literal code',()=>{
 const file={id:id('e'),name:'File [one].pdf'};
 assert.equal(attachmentId('attachment:'+file.id),file.id);
 assert.equal(attachmentId('attachment:'+file.id+'/bad'),null);
 assert.equal(attachmentId('https://example.invalid'),null);
 assert.equal(attachmentMarkdown(file),'[File  one .pdf](attachment:'+file.id+')');
 assert.equal(markdownFilename('../A:B'),'_A_B.md');
 assert.deepEqual(diagramSources('~~~mermaid\nflowchart LR\n A-->B\n~~~\n\n`mermaid`\n\n~~~text\nmermaid\n~~~'),['flowchart LR\n A-->B']);
});
