import os;os.environ['NASJ_STRICT_SIGNUP']='0'
from test_continuity import *
import subprocess
from playwright.sync_api import sync_playwright
flow();login3('owner')
i=draft('تحدّي الابتكار الصناعي')
p=api3('program',org=c,title='اليوم التعريفي',ptype='ملتقى',term='الثاني',year='1448',day='2027-01-19')
output(p,'hours','number','person:student')
output(p,'media','number','person:camera')
srv=subprocess.Popen([sys.executable,'-m','uvicorn','app:app','--port','8765','--no-proxy-headers','--log-level','error'],env={**os.environ,'NASJ_REVIEW_KEY':'qa-local'})
try:
 time.sleep(1.5)
 with sync_playwright() as w:
  browser=w.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
  tab=browser.new_page(viewport=dict(width=1370,height=960));tab.set_default_timeout(5000)
  errors=[];tab.on('pageerror',lambda exc:errors.append(str(exc)))
  tab.goto('http://127.0.0.1:8765/review?key=qa-local')
  click=lambda a,id='':tab.locator('[data-a="'+a+'"]'+('[data-id="'+id+'"]' if id else '')).first.click()
  submit=lambda:tab.locator('dialog form button.primary').click()
  shot=lambda key:tab.screenshot(path='/tmp/v4-'+key+'.png')
  click('demo','owner');click('page','studio');click('core-launch',i)
  for k,v in dict(ptype='معسكر',year='1448',term='الثاني').items():tab.locator('dialog [name='+k+']').fill(v)
  shot('launch');submit();tab.wait_for_selector('[data-a=core-output]')
  click('page','builder')
  tab.locator('[data-select="'+p+'"]').check();tab.wait_for_selector('[data-a=core-batch]')
  tab.locator('.pendingBox').scroll_into_view_if_needed();shot('report')
  click('core-batch');tab.locator('dialog [name=kind]').select_option('task');shot('batch');submit()
  tab.wait_for_selector('dialog[open]',state='hidden')
  click('logout');click('demo','student');click('page','programs');shot('inbox')
  click('page','document');tab.wait_for_selector('a[href*="/mine/"]');shot('cert')
  tab.set_viewport_size(dict(width=390,height=844));assert tab.evaluate('document.documentElement.scrollWidth<=innerWidth')
  assert not errors,errors
  print('PASS UI studio, report followups, member tasks, personal certificates')
  browser.close()
finally:srv.terminate();srv.wait()
