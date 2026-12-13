import os;os.environ['NASJ_STRICT_SIGNUP']='0'
"""متصفح: مساحة الشركات كاملة على أربعة مقاسات. python check_enterprise_ui.py (يشغّل خادمًا مؤقتًا)."""
import os,sys,time,json,tempfile,subprocess
tmp=tempfile.TemporaryDirectory();B='http://127.0.0.1:8768';OUT=os.getenv('SHOTS',tmp.name);errors=[];results=[]
os.environ.update(NASJ_REVIEW_KEY='localreviewkey',NASJ_DEMO='1',NASJ_DB=tmp.name+'/demo.sqlite',NASJ_URL=B)
subprocess.run([sys.executable,'seed.py'],check=True)
import atexit
srv=subprocess.Popen([sys.executable,'-m','uvicorn','app:app','--port','8768','--log-level','error']);atexit.register(srv.terminate);time.sleep(3)
from playwright.sync_api import sync_playwright
def ok(n,c):results.append((n,bool(c)));print(('PASS ' if c else 'FAIL ')+n,flush=True)
def overflow(p):return p.evaluate('document.documentElement.scrollWidth-innerWidth')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);c=b.new_context(viewport={'width':1440,'height':900},color_scheme='dark',locale='ar');p=c.new_page()
 
 p.goto(B+'/review?key=localreviewkey');r=c.request.post(B+'/api/nasj/login',data=json.dumps({'demo':'founder'}),headers={'X-Nasj':'1','Origin':B,'Content-Type':'application/json'});ok('دخول المنشئة',r.ok);p.on('response',lambda r:r.status>=400 and not r.url.endswith('/api/me') and errors.append('%d %s'%(r.status,r.url)));p.on('pageerror',lambda e:errors.append(str(e)));p.on('console',lambda m:m.type=='error' and 'Failed to load resource' not in m.text and errors.append(m.text));None
 def go(q,wait):
  p.goto(B+'/?view=overview&'+q);p.get_by_text(wait,exact=False).first.wait_for(timeout=15000);time.sleep(.6)
 def shot(n):p.screenshot(path=OUT+'/c-%s.png'%n)
 def click(name,exact=True):p.get_by_role('button',name=name,exact=exact).first.click()
 p.goto(B+'/?view=overview');time.sleep(3);p.screenshot(path=OUT+'/c-founder.png');ok('رابط الشركات في مركز التحكم',p.get_by_role('link',name='الشركات',exact=True).count())
 go('tab=companies','تجربتك قبل الإطلاق');ok('صفحة الإطلاق: مغلقة',p.get_by_text('مخفية عن المستخدمين',exact=False).count());shot('admin')
 p.get_by_role('button',name='إنشاء التجربة').or_(p.get_by_role('button',name='فتح التجربة')).first.click()
 p.get_by_text('تجربة معزولة',exact=False).wait_for(timeout=15000);p.get_by_text('المشاركات شهريًا').wait_for();time.sleep(.8);ok('لوحة الشركة تظهر',p.get_by_text('أولوياتك').count());shot('dash')
 click('كيف حُسب؟');ok('معادلة المؤشر',p.get_by_text('المصدر:',exact=False).count())
 p.keyboard.press('Control+k');p.get_by_role('dialog',name='الأوامر').wait_for();p.keyboard.type('التقييم');p.keyboard.press('Enter');p.get_by_text('اختر مشاركة من القائمة',exact=False).wait_for();ok('لوحة الأوامر',True)
 p.locator('.nx-list .nx-item').first.click();p.get_by_text('بطاقة التقييم').wait_for(timeout=10000);time.sleep(.5);shot('review')
 fs=p.locator('.nx fieldset');n=fs.count()
 for i in range(n):fs.nth(i).locator('button').last.click()
 p.get_by_label('ملاحظة ختامية للطالب').fill('عمل منظم. أضف دليلًا على الأرقام.')
 p.get_by_text('حُفظ',exact=True).wait_for(timeout=8000);ok('حفظ تلقائي للمسودة',True)
 c.set_offline(True);p.get_by_label('ملاحظة ختامية للطالب').fill('عمل منظم. أضف دليلًا على الأرقام. (دون اتصال)')
 p.get_by_text('لا اتصال',exact=False).wait_for(timeout=8000);c.set_offline(False);p.get_by_text('حُفظ',exact=True).wait_for(timeout=8000);ok('انقطاع الاتصال ثم إعادة الإرسال',True)
 title=p.locator('.nx h2.font-semibold').first.inner_text()
 p.keyboard.press('Control+Enter');time.sleep(2);ok('اعتماد بالاختصار والانتقال للتالي',p.locator('.nx h2.font-semibold').first.inner_text()!=title or p.get_by_text('معتمدة',exact=False).count())
 p.evaluate('document.activeElement&&document.activeElement.blur()');p.mouse.click(5,450);time.sleep(.5);before=p.locator('.nx h2.font-semibold').first.inner_text();p.keyboard.press('j');time.sleep(1.2);ok('اختصار J',p.locator('.nx h2.font-semibold').first.inner_text()!=before)
 boxes=p.locator('.nx-list input[type=checkbox]');boxes.nth(0).check();boxes.nth(1).check();click('مقارنة');p.get_by_text('العودة للتقييم').wait_for();ok('مقارنة جنبًا إلى جنب',True);shot('compare')
 for k,d in (('rubric-old1',{'name':'قالب قديم','rubric':[['دقة',60],['وضوح',40]]}),('draft-old1',{'title':'مسودة قديمة','skill':'تحليل','auto':False,'rubric':[['دقة',100]]})):
  r=c.request.post(B+'/api/nasj/company',data=json.dumps({'action':'save-draft','key':k,'rev':0,'data':d,'firm':p.url.split('firm=')[1].split('&')[0]}),headers={'X-Nasj':'1','Origin':B,'Content-Type':'application/json'});assert r.ok,r.text()
 go('tab=company&s=challenges','مسودة قديمة');click('متابعة');p.get_by_label('عنوان التحدي').wait_for();click('3. التقييم');p.get_by_label('قوالبي').select_option('rubric-old1');ok('مسودة وقالب من النسخة السابقة يفتحان',p.get_by_label('اسم المعيار 2').input_value()=='وضوح')
 go('tab=company&s=builder','ابدأ من');click('تطبيق القالب');p.get_by_label('عنوان التحدي').fill('خطة نمو لتطبيق الأنشطة')
 p.get_by_label('الوصف: السياق').fill('لدينا تطبيق أنشطة طلابية يسجل فيه عدد قليل. نريد خطة قابلة للتنفيذ خلال شهر بميزانية محدودة ومؤشرات واضحة للقياس والمتابعة.')
 p.get_by_text('حُفظت المسودة').wait_for(timeout=8000);ok('حفظ مسودة المنشئ',True)
 click('4. النشر');p.get_by_label('آخر موعد للتسليم').fill('2027-01-20');click('فحص الجودة');p.get_by_text('التعليمات جاهزة').or_(p.get_by_text('تنبيه:',exact=False)).first.wait_for();ok('فحص الجودة',True);shot('builder')
 click('نشر');p.get_by_text('كل التحديات').wait_for(timeout=10000);ok('نشر من المنشئ',p.get_by_text('خطة نمو لتطبيق الأنشطة').count())
 for s,w in [('team','أعضاء الفريق'),('insights','اقتراحات لسد الفجوة'),('reports','أقسام التقرير'),('partners','طلب تعاون جديد'),('settings','سجل التدقيق'),('appeals','اعتراض')]:
  go('tab=company&s='+s,w);ok('قسم '+s,True);shot(s)
 go('tab=company&s=reports','أقسام التقرير')
 with p.expect_download() as d:p.get_by_role('link',name='تنزيل PDF').click()
 ok('تنزيل PDF',open(d.value.path(),'rb').read(4)==b'%PDF')
 go('tab=company&s=partners','طلب تعاون جديد');p.get_by_label('ما الذي تقترحونه؟').fill('ورشة تحليل بيانات');click('إرسال');p.get_by_text('لم يُرسل لأحد',exact=False).wait_for();ok('طلب تعاون تجريبي لا يُرسل',True)
 go('tab=challenges','محاولة واحدة لكل تحدٍ');click('التفاصيل والمشاركة');p.get_by_text('كيف ستُقيَّم').wait_for();shot('student-before')
 p.get_by_label('الإجابة').fill('تحليل الفئة المستهدفة وخطة من ثلاث مراحل مع مؤشر أسبوعي.');p.locator('.nx input[type=checkbox]').last.check();click('إرسال المشاركة');click('اضغط للتأكيد');p.get_by_text('مشاركتك قيد المراجعة').or_(p.get_by_text('نتيجتك')).first.wait_for();ok('إرسال مشاركة الطالب',True);shot('student-after')
 p.goto(B+'/?view=overview&tab=company&s=dashboard');p.get_by_text('أولوياتك').wait_for()
 for w,h in [(1440,900),(768,1024),(390,844),(320,640)]:
  p.set_viewport_size({'width':w,'height':h})
  worst=[]
  for q,t in [('tab=company&s=dashboard','المشاركات شهريًا'),('tab=company&s=review','اختر مشاركة'),('tab=company&s=builder','ابدأ من'),('tab=company&s=team','أعضاء الفريق'),('tab=company&s=insights','اقتراحات لسد'),('tab=company&s=reports','أقسام التقرير'),('tab=challenges','محاولة واحدة'),('tab=companies','تجربتك قبل')]:
   p.goto(B+'/?view=overview&'+q);
   if w<980 and 'review' in q:p.locator('.nx-list').wait_for()
   else:
    try:p.get_by_text(t,exact=False).first.wait_for(timeout=8000)
    except Exception:print('NOWAIT',w,q,p.url,p.evaluate('document.body.innerText.length'));shot('nowait-%d'%w)
   time.sleep(.4)
   if overflow(p)>1:worst.append((q,overflow(p)))
  ok('لا تمرير أفقي عند %d %s'%(w,worst or ''),not worst)
  if w==390:
   p.goto(B+'/?view=overview&tab=company&s=review');p.locator('.nx-list .nx-item').first.click();p.get_by_text('بطاقة التقييم').wait_for();time.sleep(.5);ok('التقييم على الجوال بلا تمرير أفقي',overflow(p)<=1);shot('mobile-review');p.goto(B+'/?view=overview&tab=company');p.get_by_text('أولوياتك').wait_for();time.sleep(.6);shot('mobile-dash')
 p.set_viewport_size({'width':1440,'height':900});c.request.post(B+'/api/nasj/login',data=json.dumps({'demo':'firm'}),headers={'X-Nasj':'1','Origin':B,'Content-Type':'application/json'});p.goto(B+'/?ops=work');p.wait_for_url('**tab=company**',timeout=20000);ok('الرابط القديم يحوّل للمساحة الجديدة','tab=' in p.url)
 errors[:]=[e for e in errors if 'ERR_INTERNET_DISCONNECTED' not in e];ok('بلا أخطاء في المتصفح %s'%errors[:4],not errors)
 b.close()
print(sum(r for _,r in results),'/',len(results))
srv.terminate();sys.exit(0 if all(r for _,r in results) else 1)
