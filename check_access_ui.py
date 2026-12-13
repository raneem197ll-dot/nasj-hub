import os;os.environ['NASJ_STRICT_SIGNUP']='0'
from run import *
import tempfile,subprocess,time
from playwright.sync_api import sync_playwright
tmp=tempfile.TemporaryDirectory()
env={**os.environ,'NASJ_REVIEW_KEY':'qa-local','NASJ_DB':tmp.name+'/demo.sqlite'}
subprocess.run(['python','seed.py'],env=env,check=True)
srv=subprocess.Popen(['python','-m','uvicorn','app:app','--port','8765','--no-proxy-headers','--log-level','error'],env=env)
try:
 time.sleep(1.7)
 with sync_playwright() as w:
  browser=w.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
  p=browser.new_page(viewport={'width':1380,'height':940})
  p.set_default_timeout(3500);p.on('pageerror',lambda e: print('JS ERROR',str(e)[:200]))
  go=lambda path:p.goto(env['NASJ_URL']+path)
  go('/?view=overview&hub=my')
  p.locator('[data-a=gate-signup]').click()
  for k,v in dict(name='ريم أحمد الحربي',email='test@gmail.com',studentId='3344',password='Nasj@2026pass',confirm='Nasj@2026pass').items():p.locator('[name='+k+']').fill(v)
  p.locator('.gSubmit').click();p.locator('.gCode').wait_for()
  p.locator('[data-a=close]').last.click()
  p.locator('[data-a=lead-apply]').click()
  p.locator('dialog [name=club]').select_option('industry')
  p.locator('textarea').fill('قرار تكليف تجريبي رقم ٣١')
  p.screenshot(path='/tmp/a6req.png')
  p.locator('dialog .primary').click()
  p.get_by_text('قيد المراجعة').first.wait_for()
  manager=browser.new_page(viewport={'width':1280,'height':920})
  manager.set_default_timeout(3500)
  manager.goto(env['NASJ_URL']+'/review?key=qa-local')
  manager.locator('[data-id=founder]').click()
  manager.locator('[data-a=lead-review]').click()
  manager.locator('[name=confirm]').fill('نادي رواد الصناعة')
  manager.locator('[name=checked]').check()
  manager.screenshot(path='/tmp/a6approve.png')
  manager.locator('dialog .primary').click()
  manager.get_by_text('لا توجد طلبات بانتظارك.').first.wait_for()
  p.reload();p.get_by_text('دخول النادي').first.wait_for()
  p.screenshot(path='/tmp/a6done.png')
  p.get_by_text('دخول النادي').first.click()
  p.locator('[data-a=settings]').wait_for()
  print('PASS browser signup, leadership request, independent founder approval, role recognition')
finally:
 srv.terminate();srv.wait()
