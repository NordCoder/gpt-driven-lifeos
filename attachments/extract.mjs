import {openZip} from './zip.mjs'
import {xmlTree,local,kids,descendants,nodeText} from './xml.mjs'
import {extractPlainText,sniffImage,MAX_TEXT_CHARS} from './media.mjs'
import {failure} from '../service/errors.mjs'
import {extractPdf} from './pdf-provider.mjs'
const MAX_EXTRACTED=2*1024*1024,MAX_CELLS=50000
const bad=()=>{throw failure('ATTACHMENT_MALFORMED')}
const cap=()=>{throw failure('ATTACHMENT_PARSE_LIMIT')}
const by=(n,name)=>kids(n,name)[0]
const txt=(n,name)=>descendants(n,name).map(nodeText).join('')
const attr=(n,k)=>n?.attrs?.[k]??null
const parse=async(z,n)=>xmlTree(await z.read(n))
function writer(){let chars=0,lines=[];return {add(s){if(typeof s!=='string')bad();chars+=s.length+1;if(chars>MAX_EXTRACTED)cap();lines.push(s)},finish(){return lines.join('\n')}}}
// XML relationships are interpreted only as internal archive paths. Never dereference a URL.
function internal(base,target){
 if(typeof target!=='string'||!target||target.length>512||target.includes('\\')||target.includes(':')||target.includes('?')||target.includes('#')||target.includes('%'))return null
 const parts=target.startsWith('/')?[]:base.split('/').slice(0,-1)
 for(const p of target.split('/')){if(!p||p==='.')continue;if(p==='..'){if(!parts.length)return null;parts.pop()}else parts.push(p)}
 return parts.join('/')
}
async function relationships(z,part){
 const seg=part.split('/'),name=seg.pop(),path=[...seg,'_rels',name+'.rels'].join('/')
 if(!z.has(path))return new Map()
 const root=await parse(z,path),result=new Map()
 for(const x of descendants(root,'Relationship')){const id=attr(x,'Id'),target=attr(x,'Target'),type=attr(x,'Type');if(!id||result.has(id))bad();if(attr(x,'TargetMode')==='External')continue;const resolved=internal(part,target);if(resolved)result.set(id,{path:resolved,type})}
 return result
}
function wordParagraph(n){let out='';const visit=x=>{if(local(x)==='t')out+=nodeText(x);else if(local(x)==='tab')out+='\t';else if(['br','cr'].includes(local(x)))out+='\n';else if(!['del','instrText','drawing','pict','object'].includes(local(x)))for(const c of kids(x))visit(c)};visit(n);return out}
async function docx(z){
 const w=writer(),warnings=[]
 const addPart=async(name)=>{const root=await parse(z,name);const walk=n=>{switch(local(n)){
  case 'p':{const text=wordParagraph(n),style=by(by(n,'pPr')??{children:[]},'pStyle')?.attrs;const heading=style&&Object.values(style).find(v=>/^heading\d$/i.test(v));w.add(heading?'#'.repeat(Number(heading.at(-1)))+' '+text:text);return}
  case 'tbl':for(const row of kids(n,'tr')){w.add(kids(row,'tc').map(c=>descendants(c,'p').map(wordParagraph).join(' / ')).join('\t'))}return
  case 'del':case 'drawing':case 'pict':case 'object':return
  default:for(const c of kids(n))walk(c)
 }};walk(root)}
 await addPart('word/document.xml')
 for(const p of ['word/footnotes.xml','word/endnotes.xml',...z.names.filter(n=>/^word\/(header|footer)\d+\.xml$/.test(n)).slice(0,20)])if(z.has(p)){w.add(`[${p}]`);await addPart(p)}
 if(z.names.some(n=>n.startsWith('word/media/')))warnings.push('Embedded images and drawings require native document analysis.')
 return {format:'docx',text:w.finish(),warnings:[...warnings,'Text and tables only; not a visual rendering.']}
}
async function xlsx(z){
 const w=writer(),workbook=await parse(z,'xl/workbook.xml'),rels=await relationships(z,'xl/workbook.xml');let totalCells=0
 const sharedRel=[...rels.values()].find(x=>x.type?.endsWith('/sharedStrings'))?.path??'xl/sharedStrings.xml'
 const shared=z.has(sharedRel)?descendants(await parse(z,sharedRel),'si').map(n=>txt(n,'t')):[]
 const sheets=descendants(workbook,'sheet');if(sheets.length>128)cap()
 for(const sh of sheets){const id=attr(sh,'r:id')??Object.entries(sh.attrs).find(([k])=>k.endsWith(':id'))?.[1],rel=rels.get(id),name=attr(sh,'name')??'Sheet'
  if(!rel||!rel.type?.endsWith('/worksheet')||!rel.path.startsWith('xl/worksheets/')||!z.has(rel.path)){w.add(`\n[Sheet: ${name}] [unsupported sheet type]`);continue}
  w.add(`\n[Sheet: ${name}]${attr(sh,'state')&&attr(sh,'state')!=='visible'?' (hidden)':''}`)
  const root=await parse(z,rel.path)
  for(const row of descendants(root,'row')){
   const cells=[]
   for(const c of kids(row,'c')){if(++totalCells>MAX_CELLS)cap();const ref=attr(c,'r');if(ref&&!/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(ref))bad();const type=attr(c,'t');let value=by(c,'v')?nodeText(by(c,'v')):'';const formula=by(c,'f')?nodeText(by(c,'f')):null
    if(type==='s'){if(!/^\d+$/.test(value)||Number(value)>=shared.length)bad();value=shared[Number(value)]}
    else if(type==='inlineStr')value=txt(c,'t')
    else if(type==='b')value=value==='1'?'TRUE':value==='0'?'FALSE':value
    if(value!==''||formula!==null)cells.push(`${ref??'?'}: ${JSON.stringify(value)}${formula!==null?' [formula: '+JSON.stringify('='+formula)+']':''}`)
   }
   if(cells.length)w.add(cells.join(' | '))
  }
  const merges=descendants(root,'mergeCell').map(n=>attr(n,'ref')).filter(Boolean);if(merges.length)w.add('Merged cells: '+merges.join(', '))
 }
 return {format:'xlsx',text:w.finish(),warnings:['Cell values are stored/cached values. Formulas are not evaluated; styles, charts, and date formats are not rendered.']}
}
async function pptx(z){
 const w=writer(),root=await parse(z,'ppt/presentation.xml'),rels=await relationships(z,'ppt/presentation.xml'),slides=descendants(root,'sldId');if(slides.length>256)cap()
 for(let i=0;i<slides.length;i++){const sh=slides[i],id=attr(sh,'r:id')??Object.entries(sh.attrs).find(([k])=>k.endsWith(':id'))?.[1],rel=rels.get(id);if(!rel||!rel.type?.endsWith('/slide')||!rel.path.startsWith('ppt/slides/')||!z.has(rel.path))bad();w.add(`\n[Slide ${i+1}]`);const slide=await parse(z,rel.path);for(const p of descendants(slide,'p')){const s=txt(p,'t');if(s)w.add(s)}}
 return {format:'pptx',text:w.finish(),warnings:['Text in slide order, not a visual rendering. Charts, diagrams, images and speaker notes are not extracted.']}
}
async function odf(z){
 const root=await parse(z,'content.xml'),w=writer();let cells=0
 const walk=n=>{const name=local(n);if(name==='table'){w.add(`[Table: ${attr(n,'table:name')??'unnamed'}]`);for(const row of descendants(n,'table-row')){const values=kids(row,'table-cell').map(c=>{if(++cells>MAX_CELLS)cap();const repeated=attr(c,'table:number-columns-repeated');const formula=attr(c,'table:formula');const val=descendants(c,'p').map(nodeText).join(' / ')||attr(c,'office:value')||'';return `${JSON.stringify(val)}${formula?' [formula: '+JSON.stringify(formula)+']':''}${repeated&&repeated!=='1'?' [repeat '+repeated+']':''}`});const repeat=attr(row,'table:number-rows-repeated');if(values.length)w.add(values.join(' | ')+(repeat&&repeat!=='1'?' [rows repeated '+repeat+']':''))}return}
 if(name==='p'||name==='h'){w.add(nodeText(n));return}for(const c of kids(n))walk(c)};walk(root)
 return {format:'odf',text:w.finish(),warnings:['Text and tables only. Repeated cells/rows are annotated, not expanded; visual layout is not rendered.']}
}
export async function extractContent(bytes,meta){
 if(sniffImage(bytes))return null
 // Identify containers by content, not filename; every format remains downloadable.
 if(bytes[0]===80&&bytes[1]===75&&[3,5,7].includes(bytes[2])){
  const z=openZip(bytes)
  if(z.has('word/document.xml'))return docx(z)
  if(z.has('xl/workbook.xml'))return xlsx(z)
  if(z.has('ppt/presentation.xml'))return pptx(z)
  if(z.has('content.xml')&&z.has('mimetype')){const mime=extractPlainText(await z.read('mimetype'));if(mime?.startsWith('application/vnd.oasis.opendocument.'))return odf(z)}
  return {format:'zip',text:z.names.join('\n'),warnings:['Archive inventory only. Use download for the original archive; nested files are not expanded.']}
 }
 // Detect PDF and legacy binary files; never present their bytes as successfully extracted text.
 if(bytes.length>=5&&String.fromCharCode(...bytes.subarray(0,5))==='%PDF-')return extractPdf(bytes)
 const text=extractPlainText(bytes);if(text!==null)return {format:'plain_text',text,warnings:['Plain text only; no external resources are opened.']}
 return null
}
export function textPage(extraction,cursor=0){
 if(!Number.isSafeInteger(cursor)||cursor<0)throw failure('INVALID_ARGUMENT')
 const chars=Array.from(extraction.text);if(cursor>chars.length||cursor===chars.length&&cursor!==0)throw failure('INVALID_ARGUMENT')
 const end=Math.min(chars.length,cursor+MAX_TEXT_CHARS)
 return {extraction_format:extraction.format,text:chars.slice(cursor,end).join(''),warnings:extraction.warnings,text_offset:cursor,text_total_chars:chars.length,has_more:end<chars.length,...(end<chars.length&&{next_text_offset:end})}
}
