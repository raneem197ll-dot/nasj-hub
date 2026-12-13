import base64,time,fitz
from playwright.sync_api import sync_playwright
b=lambda p:base64.b64encode(open(p,'rb').read()).decode()
JS='''async([font,tpl,n])=>{
 const f=new FontFace('cert',`url(data:font/ttf;base64,${font})`);await f.load();document.fonts.add(f);
 const im=new Image();im.src='data:image/jpeg;base64,'+tpl;await im.decode();
 const t0=performance.now(),{PDFDocument}=PDFLib,doc=await PDFDocument.create();
 const c=document.createElement('canvas');c.width=1754;c.height=1240;const x=c.getContext('2d');
 for(let i=0;i<n;i++){
  x.drawImage(im,0,0);x.direction='rtl';x.textAlign='center';x.fillStyle='#26331a';
  for(const [t,y,s] of [['شهادة حضور',360,70],[i%2?'محمد بن عبدالله الحربي':'رنيم أحمد (Raneem)',580,58],['برنامج التصميم 2026 في نادي NASJ',750,36]]){x.font=s+'px cert, sans-serif';x.fillText(t,877,y)}
  const jpg=await new Promise(r=>c.toBlob(r,'image/jpeg',.88));
  const img=await doc.embedJpg(await jpg.arrayBuffer());doc.addPage([842,595]).drawImage(img,{x:0,y:0,width:842,height:595});
 }
 const bytes=await doc.save();let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));
 return {ms:performance.now()-t0,pdf:btoa(s)};
}'''
with sync_playwright() as p:
    br=p.chromium.launch(executable_path='/opt/pw-browsers/chromium-1243/chrome-linux64/chrome');pg=br.new_page();pg.set_content('<html dir=rtl></html>')
    pg.add_script_tag(path='node_modules/pdf-lib/dist/pdf-lib.min.js')
    for n in (2,100):
        r=pg.evaluate(JS,[b('assets/font.bin'),b('assets/tpl.bin'),n]);data=base64.b64decode(r['pdf']);open(f'out/client{n}.pdf','wb').write(data)
        print(n,'certs:',round(r['ms']),'ms', round(len(data)/1e6,1),'MB','pages',len(fitz.open(stream=data,filetype='pdf')))
    fitz.open('out/client2.pdf')[0].get_pixmap(dpi=80).save('out/client.png');br.close()
