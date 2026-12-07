import {failure} from '../service/errors.mjs'
// Adapter is separately testable without loading the PDF library. No page rendering,
// annotations, script execution, links, or remote font/cMap fetches.
export async function extractPdfWith(getDocumentProxy,bytes){
 const pdf=await getDocumentProxy(bytes.slice(),{isEvalSupported:false,useWasm:false,useSystemFonts:false,disableFontFace:true,useWorkerFetch:false,isOffscreenCanvasSupported:false,isImageDecoderSupported:false,maxImageSize:16777216,stopAtErrors:true,enableXfa:false,disableAutoFetch:true,disableStream:true,disableRange:true})
 try{
  if(!Number.isInteger(pdf.numPages)||pdf.numPages<1||pdf.numPages>256)throw failure('ATTACHMENT_PARSE_LIMIT')
  const lines=[],empty=[];let total=0,items=0
  for(let n=1;n<=pdf.numPages;n++){
   const page=await pdf.getPage(n);let content=''
   try{
    const r=await page.getTextContent({includeMarkedContent:false});if(!Array.isArray(r.items))throw failure('ATTACHMENT_MALFORMED')
    const parts=[]
    for(const item of r.items){if(++items>200000)throw failure('ATTACHMENT_PARSE_LIMIT');if(typeof item.str!=='string')continue;total+=item.str.length+1;if(total>2*1024*1024)throw failure('ATTACHMENT_PARSE_LIMIT');parts.push(item.str+(item.hasEOL?'\n':' '))}
    content=parts.join('').trim()
   }finally{page.cleanup?.()}
   if(!content)empty.push(n)
   lines.push(`[Page ${n}]\n${content||'[No extractable text; visual analysis required.]'}`)
  }
  if(empty.length===pdf.numPages)return null
  return {format:'pdf',text:lines.join('\n\n'),warnings:['Text layer only; layouts, diagrams and images may need native visual analysis.',...(empty.length?['Pages without extractable text: '+empty.join(', ')]:[])]}
 }finally{if(pdf.loadingTask) await pdf.loadingTask.destroy(); else await pdf.destroy()}
}
