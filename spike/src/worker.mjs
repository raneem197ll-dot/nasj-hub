import font from '../assets/font.bin';
import tpl from '../assets/tpl.bin';
import deanery from '../assets/deanery.bin';
import * as L from './lib.mjs';
export default {async fetch(req,env){
  const u=new URL(req.url),n=+u.searchParams.get('n')||1;
  const names=Array.from({length:n},(_,i)=>i%2?'محمد بن عبدالله الحربي':'رنيم أحمد (Raneem)');
  try{
    if(u.pathname==='/cert') return new Response(await L.certificates(font,tpl,names));
    if(u.pathname==='/docx') return new Response(L.report(deanery));
    if(u.pathname==='/xlsx') return new Response(L.sheet());
    if(u.pathname==='/pbkdf2') return new Response(String((await L.pbkdf2('x')).length));
    if(u.pathname==='/argon') return new Response(await L.argon('Passw0rd!x'));
    if(u.pathname==='/tx'){try{await env.DB.prepare('BEGIN IMMEDIATE').run();return new Response('accepted')}catch(e){return new Response('rejected: '+e.message)}}
    return new Response('?',{status:404});
  }catch(e){return new Response('ERR '+e.message,{status:500})}
}};
