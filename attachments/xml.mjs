import {failure} from '../service/errors.mjs'
const bad=()=>{throw failure('ATTACHMENT_MALFORMED')}
const cap=()=>{throw failure('ATTACHMENT_PARSE_LIMIT')}
// Deliberately small, non-validating XML reader for the subset used by Office.
// No DTD, external entities, XInclude or execution. Unknown constructs fail closed.
const namePattern=/^[A-Za-z_][A-Za-z0-9_.:-]*/
function entities(s){
 return s.replace(/&([^&;]{1,16});|&/g,(_,v)=>{
  if(v==='amp')return '&';if(v==='lt')return '<';if(v==='gt')return '>';if(v==='quot')return '"';if(v==='apos')return "'"
  if(/^#\d{1,7}$/.test(v??'')||/^#x[0-9a-f]{1,6}$/i.test(v??'')){const n=v[1].toLowerCase()==='x'?parseInt(v.slice(2),16):Number(v.slice(1));if(n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)&&(n>=32||[9,10,13].includes(n)))return String.fromCodePoint(n)}bad()
 })
}
export function xmlTree(bytes){
 let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{bad()}
 if(s.length>6*1024*1024)cap()
 const root={name:'#root',attrs:Object.create(null),children:[]},stack=[root];let i=0,nodes=0
 while(i<s.length){
  if(s[i]!=='<'){const end=s.indexOf('<',i),j=end<0?s.length:end;const t=entities(s.slice(i,j));if(t)stack.at(-1).children.push(t);i=j;continue}
  if(s.startsWith('<!--',i)){const j=s.indexOf('-->',i+4);if(j<0)bad();i=j+3;continue}
  if(s.startsWith('<![CDATA[',i)){const j=s.indexOf(']]>',i+9);if(j<0)bad();stack.at(-1).children.push(s.slice(i+9,j));i=j+3;continue}
  if(s.startsWith('<?',i)){const j=s.indexOf('?>',i+2);if(j<0)bad();i=j+2;continue}
  if(s.startsWith('<!',i))bad()
  const closing=s[i+1]==='/';i+=closing?2:1;const m=namePattern.exec(s.slice(i,i+256));if(!m)bad();const name=m[0];i+=name.length
  const ws=()=>{while(i<s.length&&/\s/.test(s[i]))i++};ws()
  if(closing){if(s[i++]!=='>'||stack.length===1||stack.pop().name!==name)bad();continue}
  if(++nodes>150000||stack.length>80)cap()
  const attrs=Object.create(null);let ended=false,self=false
  while(i<s.length){ws();if(s[i]==='>'){i++;ended=true;break}if(s.startsWith('/>',i)){i+=2;ended=true;self=true;break}
   const a=namePattern.exec(s.slice(i,i+256));if(!a||Object.hasOwn(attrs,a[0])||Object.keys(attrs).length>=128)bad();i+=a[0].length;ws();if(s[i++]!=='=')bad();ws();const q=s[i++];if(q!=='"'&&q!=="'")bad();const j=s.indexOf(q,i);if(j<0||j-i>65536||s.slice(i,j).includes('<'))bad();attrs[a[0]]=entities(s.slice(i,j));i=j+1
  }
  if(!ended)bad();const node={name,attrs,children:[]};stack.at(-1).children.push(node);if(!self)stack.push(node)
 }
 if(stack.length!==1||root.children.filter(v=>typeof v!=='string').length!==1||root.children.some(v=>typeof v==='string'&&v.trim()))bad()
 return root.children.find(v=>typeof v!=='string')
}
export const local=n=>n.name.split(':').at(-1)
export const kids=(n,name)=>n.children.filter(v=>typeof v!=='string'&&(!name||local(v)===name))
export function descendants(n,name){const result=[];const walk=x=>{if(local(x)===name)result.push(x);for(const c of kids(x))walk(c)};walk(n);return result}
export function nodeText(n){return n.children.map(v=>typeof v==='string'?v:nodeText(v)).join('')}
