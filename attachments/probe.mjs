import {fixtures} from './probe-fixtures.mjs'
import {nativeResult} from './api.mjs'
import {extractContent,textPage} from './extract.mjs'
import {failure} from '../service/errors.mjs'
export const probeSchema={type:'object',additionalProperties:false,required:['format'],properties:{format:{type:'string',enum:['image','pdf','docx','xlsx','scan']},delivery:{type:'string',enum:['native','extract']}}}
export async function mediaProbe(args){
 if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(k=>!['format','delivery'].includes(k))||args.delivery!==undefined&&!['native','extract'].includes(args.delivery)||typeof args.format!=='string'||!Object.hasOwn(fixtures,args.format))throw failure('INVALID_ARGUMENT')
 const f=fixtures[args.format]
 if(args.delivery==='extract'){const data=Uint8Array.from(atob(f.data),c=>c.charCodeAt(0)),extraction=await extractContent(data,{mime_type:f.mime});return extraction?{status:'ok',synthetic:true,format:args.format,delivery:'extracted_text',...textPage(extraction)}:{status:'ok',synthetic:true,format:args.format,delivery:'no_extractable_text',note:'Native delivery or OCR is required.'}}
 const block=args.format==='image'?{type:'image',data:f.data,mimeType:f.mime}:{type:'resource',resource:{uri:`telegram-probe:${args.format}`,mimeType:f.mime,blob:f.data}}
 return nativeResult({status:'ok',synthetic:true,format:args.format,note:'Read the actual native content. If not visible, report that the host did not expose it; do not guess.'},[block])
}
