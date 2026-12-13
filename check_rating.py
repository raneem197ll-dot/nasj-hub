import os;os.environ['NASJ_STRICT_SIGNUP']='0'
# تقييم تحدٍ من المسار القديم في استوديو التقييم الجديد: مسودة تلقائية، اعتماد، وبقاء الوضع الداكن.
from run import *
import tempfile,subprocess,time,json
from playwright.sync_api import sync_playwright
tmp=tempfile.TemporaryDirectory()
env={**os.environ,'NASJ_REVIEW_KEY':'qa-local','NASJ_DB':tmp.name+'/demo.sqlite'}
subprocess.run(['python','seed.py'],env=env,check=True)
subprocess.run(["python","-c","from store import *;db=connect();db.execute(\"INSERT INTO entries VALUES('try9','first','student','حل الطالب',?,?,NULL)\",(today(),now()));db.commit()"],env=env,check=True)
srv=subprocess.Popen(['python','-m','uvicorn','app:app','--port','8765','--no-proxy-headers','--log-level','error'],env=env)
try:
 time.sleep(1.7)
 with sync_playwright() as w:
  browser=w.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
  c=browser.new_context(viewport={'width':1380,'height':940});p=c.new_page();p.set_default_timeout(15000)
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  base=env['NASJ_URL'];p.goto(base+'/review?key=qa-local')
  assert c.request.post(base+'/api/nasj/login',data=json.dumps({'demo':'firm'}),headers={'X-Nasj':'1','Origin':base,'Content-Type':'application/json'}).ok
  p.goto(base+'/?view=overview&tab=company&s=review&entry=try9')
  p.get_by_text('بطاقة التقييم').wait_for()
  assert p.locator('.theme-toggle:visible').count()==0;theme=p.locator('html').get_attribute('data-theme');assert theme=='dark'
  cards=p.locator('.nx fieldset')
  for i in range(cards.count()):cards.nth(i).locator('button').last.click()
  p.get_by_label('ملاحظة ختامية للطالب').fill('فكرة واضحة')
  p.get_by_text('حُفظ',exact=True).wait_for()
  for size in (390,1440):
   p.set_viewport_size({'width':size,'height':950});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),size
  p.reload();p.get_by_label('ملاحظة ختامية للطالب').wait_for();assert p.get_by_label('ملاحظة ختامية للطالب').input_value()=='فكرة واضحة'
  p.get_by_role('button',name='إرسال التقييم',exact=False).click()
  p.goto(base+'/?view=overview&tab=company&s=review&entry=try9');p.get_by_text('معتمدة: 100 / 100',exact=False).wait_for()
  assert p.locator('html').get_attribute('data-theme')==theme and not errors,errors
  print('PASS grade, autosave, reload draft, approval, theme reload')
finally:
 srv.terminate();srv.wait()
