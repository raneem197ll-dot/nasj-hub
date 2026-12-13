from store import *
import html,base64,io,zipfile
from weasyprint import HTML
from weasyprint.urls import URLFetcher
import qrcode,fitz
from PIL import Image
from docx import Document
from openpyxl import Workbook,load_workbook
def esc(x):return html.escape(str(x))
def uri(b,mime='image/png'):return 'data:'+mime+';base64,'+base64.b64encode(b).decode()
def qr(url):
 out=io.BytesIO();qrcode.make(url,border=2).save(out,format='PNG');return uri(out.getvalue())
def pdf(s):return HTML(string=s,url_fetcher=URLFetcher(allowed_protocols=["data"])).write_pdf()
def snap(ctx,r):
 db=ctx.db;u=r['target'];path=ctx.path(r['scope'])
 person=one(db,'SELECT name,student FROM users WHERE id=?',u)
 members=[m for m in ctx.ms if m['user']==u and (r['scope'] in ctx.path(m['unit']) or m['unit'] in path)]
 tasks=[]
 for t in rows(db,"SELECT * FROM records WHERE c=? AND target=? AND kind='task' AND state='approved' AND deleted=0 ORDER BY updated",ctx.c,u):
  chain=ctx.path(t['scope'])
  if r['scope'] not in chain:continue
  b=json.loads(t['body']);tasks.append({'title':t['title'],'program':' / '.join(ctx.nodes[i]['name'] for i in chain[1:] if ctx.nodes[i]['kind'] in ('program','event')),'skill':b.get('skill',''),'date':b.get('approvedAt',''),'by':b.get('approvedBy',''),'points':b.get('earned',0)})
 info=json.loads(ctx.club['info'])
 return dict(title=r['title'],name=person['name'],student=person['student'],club=ctx.club['name'],university=info.get('university',''),scope=' · '.join(ctx.nodes[i]['name'] for i in path[1:]),positions=[' · '.join([m['position'],m['since'],m['until'] or 'حتى تاريخه']) for m in members],tasks=tasks,date=today(),term=info.get('term',''),demo=TEST)
BASE='''@page{size:A4;margin:19mm 17mm 21mm;@bottom-center{content:counter(page) " / " counter(pages);font-size:10pt;color:#756770}}*{box-sizing:border-box}body{font:12pt/1.85 "Noto Naskh Arabic",serif;color:#28172d;margin:0}header{padding:14pt 5pt;border-top:5pt solid #28172d;border-bottom:1pt solid #d8c8be}h1,h2,b{font-family:"Noto Kufi Arabic"}h1{font-size:24pt;margin:15pt 0 0}h2{font-size:14pt;color:#9f3719;margin:13pt 0 4pt}small{color:#735e63}table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{text-align:right;padding:6pt;border-bottom:1px solid #e1d8d6;overflow-wrap:anywhere;font-size:11pt}th{background:#f5eee7}tr,footer{break-inside:avoid}footer{margin-top:20pt;border-top:1pt solid #beab94;padding:10pt 0}img{width:26mm;float:left}p{margin:3pt 0;white-space:pre-wrap;overflow-wrap:anywhere}'''
def render(s,token='',base='',approver=''):
 tasks=''.join('<tr>'+''.join('<td>'+esc(t[k])+'</td>' for k in ['program','title','skill','date'])+'</tr>' for t in s['tasks'])
 foot='مسودة للمراجعة · لم تُعتمد بعد'
 if token:foot='<img src="'+qr(base+'/verify/'+token)+'"><b>اعتمدها '+esc(approver)+'</b><br>المرجع <span dir="ltr">'+token+'</span><br>للتحقق امسح الرمز'
 return pdf(f"""<html dir="rtl" lang="ar"><style>{BASE}</style><header><b>{esc(s['university'])} &nbsp; / &nbsp; {esc(s['club'])}</b><br><small>{esc(s['scope'])} &nbsp; · &nbsp; {s['date']}</small></header>
 <h1>{esc(s['title'])}</h1><small>{'بيانات تجريبية · غير صالحة للاستخدام الرسمي' if s['demo'] else esc(s['term'])}</small>
 <h2>{esc(s['name'])}</h2><p>الرقم الجامعي &nbsp; {esc(s['student'] or 'غير مسجل')}</p><p>{'<br>'.join(map(esc,s['positions']))}</p>
 <h2>المساهمات المعتمدة &nbsp; {len(s['tasks'])}</h2>
 <table><thead><tr><th>البرنامج</th><th>المساهمة</th><th>المهارة الممارسة</th><th>الاعتماد</th></tr></thead><tbody>{tasks}</tbody></table>
 <p>يسجّل هذا البيان المشاركة والتنفيذ ولا يحدّد مستوى إتقان مهني.</p><footer>{foot}</footer></html>""")
def clean_cell(x):
 x=str(x or '')
 return "'"+x if x.lstrip().startswith(('=','-','+','@')) else x
def export(title,cols,table,fmt):
 out=io.BytesIO()
 if fmt=='xlsx':
  wb=Workbook();ws=wb.active;ws.sheet_view.rightToLeft=True;ws.freeze_panes='A2'
  for r in [cols,*table]:ws.append([clean_cell(v) for v in r])
  for col in ws.columns:ws.column_dimensions[col[0].column_letter].width=26
  wb.save(out)
 elif fmt=='docx':
  from docx.oxml import OxmlElement
  doc=Document();doc.add_heading(title,0).alignment=2
  t=doc.add_table(rows=0,cols=len(cols));t.style='Table Grid';t._tbl.tblPr.append(OxmlElement('w:bidiVisual'))
  for r in [cols,*table]:
   for cell,val in zip(t.add_row().cells,r):
    cell.text=str(val);cell.paragraphs[0].alignment=2;cell.paragraphs[0]._p.get_or_add_pPr().append(OxmlElement('w:bidi'))
  doc.save(out)
 else:
  lines=''.join('<tr>'+''.join('<td>'+esc(v)+'</td>' for v in r)+'</tr>' for r in table)
  return pdf('<html dir="rtl"><style>'+BASE+'</style><header>نَسْج · '+today()+'</header><h2>'+esc(title)+'</h2><table><thead><tr>'+''.join('<th>'+esc(v)+'</th>' for v in cols)+'</tr></thead>'+lines+'</table></html>')
 return out.getvalue()
def names_from_excel(data):
 with zipfile.ZipFile(io.BytesIO(data)) as z:
  require(sum(i.file_size for i in z.infolist())<24000000,'الجدول كبير',413)
 book=load_workbook(io.BytesIO(data),read_only=True,data_only=True,keep_links=False)
 try:return [[str(x or '')[:600] for x in row] for row in book.active.iter_rows(max_col=30,max_row=502,values_only=True) if any(row)]
 finally:book.close()
def certificates(template,people,x,y,size,color,single,subtitles=None,line=.7):
 require(0.05<=x<=.95 and .05<=y<=.95 and 0.01<=size<=.1,'ضبط الاسم غير صالح',422)
 if template[:5]==b'%PDF-':
  src=fitz.open(stream=template,filetype='pdf');require(len(src)==1 and not src.needs_pass,'القالب صفحة واحدة فقط',422)
  w,h=src[0].rect.width,src[0].rect.height
 else:
  img=Image.open(io.BytesIO(template));require(img.width*img.height<18000000,'الصورة كبيرة',422)
  w=842;h=w*img.height/img.width;src=None
 require(80<min(w,h) and max(w,h)<4500,'أبعاد القالب غير مناسبة',422)
 # Shape Arabic with Pango and keep PDF background as vector artwork.
 from PIL import ImageFont
 font=ImageFont.truetype('/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf',100)
 sheets=[]
 for idx,n in enumerate(people):
  f=min(w*size,w*min(x,1-x)*1.88*100/max(font.getlength(n),1),h*min(y,1-y)*1.35)
  subtitle=subtitles[idx] if subtitles else ''
  fs=min(w*size*.62,w*92/max(font.getlength(subtitle),1))
  sub=f'<div style="font-size:{fs}pt;top:{line*100}%;left:50%">{esc(subtitle)}</div>' if subtitle else ''
  sheets.append(f'<section>{sub}<div style="font-size:{f}pt">{esc(n)}</div></section>')
 overlay=pdf(f'<html dir="rtl"><style>@page{{size:{w}pt {h}pt;margin:0}}body{{margin:0}}section{{position:relative;break-after:page;height:{h}pt}}div{{position:absolute;font-family:"Noto Sans Arabic";font-weight:bold;color:{color};white-space:nowrap;top:{y*100}%;left:{x*100}%;transform:translate(-50%,-50%);line-height:1}}</style>'+''.join(sheets)+'</html>')
 ink=fitz.open(stream=overlay,filetype="pdf");require(len(ink)==len(people),'تعذرت مطابقة عدد الصفحات',422)
 dst=fitz.open();ref=0
 for i in range(len(people)):
  pg=dst.new_page(width=w,height=h)
  if src:pg.show_pdf_page(pg.rect,src,0)
  else:ref=pg.insert_image(pg.rect,stream=template,xref=ref)
  pg.show_pdf_page(pg.rect,ink,i)
 if single:return dst.tobytes(garbage=3,deflate=True)
 out=io.BytesIO()
 with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
  for i,n in enumerate(people):
   page=fitz.open();page.insert_pdf(dst,from_page=i,to_page=i)
   z.writestr(str(i+1)+'-'+''.join(c for c in n if c.isalnum() or c in ' -_')+'.pdf',page.tobytes(deflate=True))
 return out.getvalue()
