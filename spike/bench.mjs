import fs from 'node:fs';
import * as L from './src/lib.mjs';
const font=fs.readFileSync('assets/font.bin'),tpl=fs.readFileSync('assets/tpl.bin'),dn=fs.readFileSync('assets/deanery.bin');
const names=n=>Array.from({length:n},()=>'محمد بن عبدالله الحربي');
async function t(label,fn,reps=7){const a=[];for(let i=0;i<reps;i++){const s=process.cpuUsage();await fn();const u=process.cpuUsage(s);a.push((u.user+u.system)/1000)}a.sort((x,y)=>x-y);console.log(label,'median',a[reps>>1].toFixed(0),'ms  (min',a[0].toFixed(0),')')}
for(let i=0;i<5;i++)await L.certificates(font,tpl,names(1));
await t('cert x1',()=>L.certificates(font,tpl,names(1)));
await t('cert x10',()=>L.certificates(font,tpl,names(10)));
await t('cert x100',()=>L.certificates(font,tpl,names(100)),5);
await t('docx report',()=>L.report(dn));
await t('xlsx 500 rows',()=>L.sheet(500));
await t('pbkdf2 100k',()=>L.pbkdf2('Passw0rd!x'));
await t('argon2id (current settings)',()=>L.argon('Passw0rd!x'),5);
