// Run only after npm install --save-exact --ignore-scripts unpdf@2.2.3 on Node 24.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {extractPdf} from '../attachments/pdf-provider-unpdf.mjs'
const text=await extractPdf(new Uint8Array(await readFile('attachments/fixtures/announcement.pdf')))
assert.equal(text.format,'pdf');assert.match(text.text,/ВЕТЕР-1936/);assert.match(text.text,/14:30/);assert.match(text.text,/\[Page 2\]/)
assert.equal(await extractPdf(new Uint8Array(await readFile('attachments/fixtures/scanned.pdf'))),null)
console.log('Real pinned PDF library: Cyrillic, multipage, scan detection passed.')
