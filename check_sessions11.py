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
  for k,v in dict(name='ريم أحمد الحربي',email='test@gmail.com',studentId='3344',password='Nasj@2026pass',confirm='Nasj@2026pass').items():p.locator('#ops [name='+k+']').fill(v)
  p.locator('.gSubmit').click();p.locator('.gCode').wait_for()
  p.locator('[data-a=close]').last.click()
  p.locator('[data-a=lead-apply]').wait_for()
  assert not p.evaluate("Object.keys(localStorage).some(k=>/users|session|lcodes/.test(k))")
  q=browser.new_page();q.set_default_timeout(4000);q.goto(env['NASJ_URL']+'/?view=overview&hub=my')
  for k,v in dict(email='test@gmail.com',password='Nasj@2026pass').items():q.locator('#ops [name='+k+']').fill(v)
  q.locator('.gSubmit').click();q.locator('[data-a=lead-apply]').wait_for()
  p.reload();p.get_by_text('جلساتي',exact=True).first.click()
  p.locator('#ops dialog[open] button').first.click()
  p.get_by_text('هذه جلستك الوحيدة',exact=False).wait_for()
  q.reload();q.locator('.gSubmit').wait_for()
  p.locator('#ops dialog[open] button').last.click()
  p.locator('[data-a=logout]').click();p.locator('.gSubmit').wait_for()
  print('PASS account creation, two isolated sessions, remote logout, local logout')
finally:
 srv.terminate();srv.wait()
