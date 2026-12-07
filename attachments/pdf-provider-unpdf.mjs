// Canonical Sites build only. Install the exact audited dependency and run the runtime acceptance test.
import {getDocumentProxy} from 'unpdf'
import {extractPdfWith} from './pdf-core.mjs'
export const pdfParserAvailable=true
export async function extractPdf(bytes){return extractPdfWith(getDocumentProxy,bytes)}
