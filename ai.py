"""مساعد المقيّم والمنشئ: قواعد محلية فقط. لا يُرسل أي نص خارج الخادم، ولا يقرر نتيجة.

لربط نموذج لغوي لاحقًا استبدلي دالتي assist و draft بمزوّد له الواجهة نفسها،
بعد موافقة صريحة على إرسال أعمال الطلاب إليه.
"""
import re,io,csv,zipfile
from collections import Counter

PROVIDER='مساعد محلي بقواعد ثابتة، وليس نموذج ذكاء اصطناعي'
TEXT_EXT={'txt','md','csv','py','js','java','c','cpp','css','html','json','sql','ipynb'}
STOP=set('من في على إلى عن مع أو و ثم أن إن لا ما هو هي هذا هذه ذلك التي الذي كل قد تم بين عند the a an of to and or for in on with is are be'.split())

def words(s):
 s=re.sub(r'[ً-ْـ]','',str(s).lower())
 s=re.sub('[أإآ]','ا',s).replace('ة','ه').replace('ى','ي')
 out=[]
 for w in re.findall(r'[0-9a-z؀-ۿ]+',s):
  if w.startswith('ال') and len(w)>4:w=w[2:]
  if len(w)>2 and w not in STOP:out.append(w)
 return out

def extract(raw,ext):
 """نص قابل للمعاينة من ملف. يعيد '' لما لا يُقرأ نصيًا."""
 try:
  if ext in TEXT_EXT:return raw[:200000].decode('utf-8-sig','replace')[:20000]
  if ext in ('docx','xlsx','pptx'):
   with zipfile.ZipFile(io.BytesIO(raw)) as z:
    if sum(i.file_size for i in z.infolist())>30_000_000:return ''
    if ext=='pptx':
     names=sorted(n for n in z.namelist() if re.fullmatch(r'ppt/slides/slide\d+\.xml',n))
     return '\n'.join(' '.join(re.findall(r'<a:t>([^<]*)</a:t>',z.read(n).decode('utf-8','replace'))) for n in names)[:20000]
  if ext=='docx':
   from docx import Document
   d=Document(io.BytesIO(raw))
   return '\n'.join([p.text for p in d.paragraphs]+[' | '.join(c.text for c in r.cells) for t in d.tables for r in t.rows])[:20000]
  if ext=='xlsx':
   from openpyxl import load_workbook
   wb=load_workbook(io.BytesIO(raw),read_only=True,data_only=True);out=[]
   for ws in wb.worksheets[:5]:
    out.append('## '+ws.title)
    for row in ws.iter_rows(max_row=200,max_col=20,values_only=True):
     out.append(' | '.join('' if v is None else str(v) for v in row))
   return '\n'.join(out)[:20000]
  if ext=='pdf':
   import fitz
   with fitz.open(stream=raw,filetype='pdf') as d:
    return '\n'.join(d[i].get_text() for i in range(min(len(d),30)))[:20000]
 except Exception:return ''
 return ''

def assist(deliver,criteria,text,types,files,links):
 """إشارات للمقيّم: ملخص ومطابقة ونواقص واقتراح ملاحظات. كلها تحتاج تحققًا بشريًا."""
 text=str(text or '')
 have=Counter(words(text))
 sentences=[s.strip() for s in re.split(r'(?<=[.!؟?])\s+|\n+',text) if len(s.strip())>25]
 freq=lambda s:sum(have[w] for w in set(words(s)))/(1+len(words(s)))
 summary=sorted(sentences[:60],key=freq,reverse=True)[:3]
 requirements=[r.strip(' -•*0123456789.)') for r in re.split(r'[\n؛]+',deliver or '') if len(r.strip())>5][:12]
 match=[]
 for r in requirements:
  w=set(words(r));hit=sum(1 for x in w if x in have)
  match.append(dict(item=r,found=bool(w) and hit/len(w)>=.4))
 missing=[]
 kinds={f.rsplit('.',1)[-1].lower() for f in files}
 need={'sheet':{'xlsx','csv'},'design':{'png','jpg','jpeg','webp','pdf'},'video':{'mp4','mov','webm'},'code':{'py','js','java','c','cpp','html','css','sql','ipynb','zip'},'file':{'pdf','docx','pptx','zip','txt','md'}}
 label={'sheet':'جدول','design':'تصميم','video':'فيديو','code':'كود','file':'ملف','text':'نص','link':'رابط'}
 for t in types:
  if t in need and not kinds&need[t] and not (t in ('design','video','code') and links):missing.append('لم يُرفق '+label[t])
  if t=='text' and len(words(text))<30:missing.append('النص قصير جدًا')
  if t=='link' and not links:missing.append('لا يوجد رابط')
 suggestions=[]
 for i,name in enumerate(criteria):
  w=set(words(name))
  if w and not any(x in have for x in w):
   suggestions.append(dict(criterion=i,text='لم أجد ذكرًا صريحًا لـ«'+name+'». تحقّقي من العمل، وإن غاب فاطلبي توضيحه.'))
 return dict(provider=PROVIDER,words=len(text.split()),links=len(links),summary=summary,match=match,missing=missing,suggestions=suggestions)

def draft(brief,sector,template):
 """مسودة تحدٍ من وصف قصير وقالب قطاعي. تُراجع قبل النشر."""
 brief=brief.strip()
 first=re.split(r'[.\n؟!]',brief)[0][:80]
 return dict(provider=PROVIDER,title=template['title'] if not first else first,
  details='السياق:\n'+brief+'\n\nالمطلوب منك:\n١. حدّد المشكلة والمستفيد.\n٢. اعرض البيانات أو الافتراضات التي استندت إليها.\n٣. قدّم حلًا قابلًا للتنفيذ مع أولوياته.\n٤. اذكر كيف يُقاس النجاح.\n\nقطاع العمل: '+(sector or 'عام'),
  deliver=template['deliver'],types=template['types'],skills=template['skills'],rubric=template['rubric'],effort=template['effort'],level=template['level'])

TEMPLATES={
 'business':dict(name='أعمال وتسويق',title='خطة نمو لمنتج',deliver='تحليل الفئة المستهدفة\nثلاث قنوات مع ميزانية\nمؤشرات قياس',types=['file','sheet'],skills=['التسويق','تحليل البيانات'],level='متوسط',effort='٤ ساعات',rubric=[['فهم الجمهور',30],['واقعية الخطة',40],['مؤشرات القياس',30]]),
 'finance':dict(name='مالية ومحاسبة',title='تحليل قوائم مالية',deliver='جدول النسب المالية\nتفسير التغيرات\nتوصية مدعومة',types=['sheet','text'],skills=['التحليل المالي','المحاسبة'],level='متوسط',effort='٣ ساعات',rubric=[['صحة الحساب',40],['تفسير النتائج',35],['التوصية',25]]),
 'design':dict(name='تصميم وتجربة مستخدم',title='تحسين تجربة شاشة',deliver='المشكلة الحالية\nنموذج مقترح\nمبررات القرارات',types=['design','link'],skills=['تجربة المستخدم','التصميم'],level='متوسط',effort='٥ ساعات',rubric=[['فهم المستخدم',25],['سهولة الاستخدام',35],['التنفيذ البصري',25],['تبرير القرارات',15]]),
 'code':dict(name='برمجة وبيانات',title='حل برمجي لمشكلة',deliver='الكود مع تعليمات التشغيل\nاختبارات أساسية\nشرح القرارات',types=['code','text'],skills=['البرمجة','حل المشكلات'],level='متوسط',effort='٦ ساعات',rubric=[['صحة الحل',50],['وضوح الكود',25],['الاختبارات',25]]),
 'engineering':dict(name='هندسة وعمليات',title='تحسين عملية تشغيلية',deliver='مخطط العملية الحالية\nنقاط الهدر\nالعملية المقترحة وأثرها',types=['file','design'],skills=['تحسين العمليات','التفكير المنهجي'],level='متقدم',effort='٦ ساعات',rubric=[['تشخيص العملية',35],['جدوى الحل',40],['قياس الأثر',25]]),
 'health':dict(name='صحة',title='خطة توعية صحية',deliver='الفئة المستهدفة\nالرسائل ومصادرها\nخطة القياس',types=['file','text'],skills=['التوعية الصحية','التواصل'],level='مبتدئ',effort='٣ ساعات',rubric=[['دقة المحتوى ومصادره',45],['ملاءمة الجمهور',30],['خطة القياس',25]]),
 'media':dict(name='إعلام ومحتوى',title='حملة محتوى قصيرة',deliver='الفكرة والرسالة\nفيديو أو لوحة قصصية\nخطة النشر',types=['video','file'],skills=['صناعة المحتوى','التواصل'],level='مبتدئ',effort='٤ ساعات',rubric=[['وضوح الرسالة',35],['جودة التنفيذ',40],['خطة النشر',25]]),
}
