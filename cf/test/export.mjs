import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {csv, xlsx, docx} from '../public/sheet.js'
const {outputFiles} = await build({entryPoints:['src/http.ts'],bundle:true,format:'esm',write:false})
const {csvCell} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
for (const value of ['=1+2',' +1',' -2','@x','\tvalue','\n=2','\rvalue','\uFEFF =1','＝3','٠٠١٢','0012','محاسبة، تسويق','"اسم",فرع']) {
  const result=csvCell(value)
  assert.equal(await csv(['h'],[[value]]).text(),'h\r\n'+result)
  if (['٠٠١٢','0012','محاسبة، تسويق'].includes(value)) assert.equal(result,value)
  else if (value.startsWith('"')) assert.equal(result,'"""اسم"",فرع"')
  else assert.ok(result.replace(/^"/,'').startsWith("'"),JSON.stringify(value))
}
const header=['الاسم','الرقم'], rows=[['سارة سالم الحربي','0012']]
for (const blob of [xlsx([{name:'طلاب',header,rows}]),docx('تقرير',header,rows)]) {
  assert.equal(Buffer.from(await blob.arrayBuffer()).subarray(0,2).toString(),'PK')
}
console.log('PASS 13 CSV cases on client + server, XLSX and DOCX ZIP signatures')
