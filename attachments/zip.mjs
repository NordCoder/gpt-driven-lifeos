import {failure} from '../service/errors.mjs'
const MAX_ENTRIES=2048,MAX_EXPANDED=24*1024*1024,MAX_PART=6*1024*1024
const bad=()=>{throw failure('ATTACHMENT_MALFORMED')}
const cap=()=>{throw failure('ATTACHMENT_PARSE_LIMIT')}
const utf8=new TextDecoder('utf-8',{fatal:true})
const crcTable=Uint32Array.from({length:256},(_,i)=>{let n=i;for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0})
export function crc32(bytes){let n=0xffffffff;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0}
const safePath=s=>s.length>0&&s.length<=512&&!s.startsWith('/')&&!s.includes('\\')&&!s.includes('\0')&&!s.split('/').some(v=>v==='..'||v==='.')&&!/^[a-z]:/i.test(s)
export function openZip(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<22)bad()
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u16=o=>v.getUint16(o,true),u32=o=>v.getUint32(o,true)
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break}
 if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))bad()
 const count=u16(end+10),centralSize=u32(end+12),centralOffset=u32(end+16)
 if(count>MAX_ENTRIES||centralSize>bytes.length)cap()
 if(centralOffset+centralSize!==end)bad()
 const files=new Map();let total=0,pos=centralOffset;const intervals=[]
 for(let i=0;i<count;i++){
  if(pos+46>end||u32(pos)!==0x02014b50)bad()
  const flags=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),compressed=u32(pos+20),size=u32(pos+24),nl=u16(pos+28),el=u16(pos+30),cl=u16(pos+32),disk=u16(pos+34),local=u32(pos+42)
  if(pos+46+nl+el+cl>end||disk||flags&0x2041||![0,8].includes(method))bad()
  let name;try{name=utf8.decode(bytes.subarray(pos+46,pos+46+nl))}catch{bad()}
  if(!safePath(name)||files.has(name))bad()
  total+=size;if(size>MAX_PART||total>MAX_EXPANDED||size>Math.max(256*1024,compressed*200))cap()
  if(local+30>centralOffset||u32(local)!==0x04034b50||u16(local+6)!==flags||u16(local+8)!==method)bad()
  const ln=u16(local+26),le=u16(local+28),start=local+30+ln+le
  if(start>centralOffset||start+compressed>centralOffset)bad()
  let localName;try{localName=utf8.decode(bytes.subarray(local+30,local+30+ln))}catch{bad()}
  if(localName!==name||(method===0&&compressed!==size))bad()
  if(!(flags&8)&&(u32(local+14)!==crc||u32(local+18)!==compressed||u32(local+22)!==size))bad()
  intervals.push([local,start+compressed]);files.set(name,{name,size,compressed,method,crc,start});pos+=46+nl+el+cl
 }
 if(pos!==end)bad();intervals.sort((a,b)=>a[0]-b[0]);for(let i=1;i<intervals.length;i++)if(intervals[i][0]<intervals[i-1][1])bad()
 return {names:[...files.keys()],has:n=>files.has(n),async read(name){
  const f=files.get(name);if(!f)bad();const input=bytes.subarray(f.start,f.start+f.compressed);let result
  if(f.method===0)result=input.slice();else{
   const reader=new Blob([input]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();result=new Uint8Array(f.size);let used=0
   try{for(;;){const {done,value}=await reader.read();if(done)break;if(used+value.length>result.length)cap();result.set(value,used);used+=value.length}if(used!==result.length)bad()}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
  }
  if(crc32(result)!==f.crc)bad();return result
 }}
}
