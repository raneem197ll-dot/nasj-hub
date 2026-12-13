import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import {zipSync,strToU8} from 'fflate';
import {argon2id} from 'hash-wasm';

export async function certificates(font,tpl,names){
  const doc=await PDFDocument.create(); doc.registerFontkit(fontkit);
  const f=await doc.embedFont(font,{subset:false});
  const bg=await doc.embedJpg(tpl);
  for(const n of names){
    const p=doc.addPage([842,595]);
    p.drawImage(bg,{x:0,y:0,width:842,height:595});
    for(const [t,y,s] of [['شهادة حضور',420,34],[n,310,28],['برنامج التصميم 2026 في نادي NASJ',230,18]])
      p.drawText(t,{x:(842-f.widthOfTextAtSize(t,s))/2,y,size:s,font:f,color:rgb(.15,.2,.1)});
  }
  return doc.save();
}
export function report(template){
  const d=new Docxtemplater(new PizZip(template),{delimiters:{start:'{{',end:'}}'},paragraphLoop:true,linebreaks:true,nullGetter:()=>''});
  d.render({programs:[1,2,3].map(i=>({title:'برنامج '+i,outputs:'مخرجات',photos:''}))});
  return d.getZip().generate({type:'uint8array'});
}
export function sheet(rows=500){
  const cell=v=>`<c t="inlineStr"><is><t>${v}</t></is></c>`;
  const xml=`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${Array.from({length:rows},(_,i)=>`<row>${cell('عضو '+i)}${cell('حضور')}</row>`).join('')}</sheetData></worksheet>`;
  return zipSync({'xl/worksheets/sheet1.xml':strToU8(xml)});
}
export async function pbkdf2(pw){
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new Uint8Array(16),iterations:100000},k,256));
}
// نفس إعدادات argon2 في النسخة الحالية (argon2-cffi الافتراضية)
export const argon=pw=>argon2id({password:pw,salt:new Uint8Array(16),iterations:3,memorySize:65536,parallelism:4,hashLength:32,outputType:'hex'});
