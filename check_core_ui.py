import os;os.environ['NASJ_STRICT_SIGNUP']='0'
from test_core import *
from playwright.sync_api import sync_playwright
import subprocess,time
def test_browser(club):
 env={**os.environ,'NASJ_REVIEW_KEY':'qa-local'}
 srv=subprocess.Popen([sys.executable,'-m','uvicorn','app:app','--port','8765','--no-proxy-headers','--log-level','error'],env=env)
 try:
  time.sleep(1.6)
  with sync_playwright() as w:
   browser=w.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
   p=browser.new_page(viewport={'width':1400,'height':980})
   p.set_default_timeout(5500);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
   go=lambda path:p.goto('http://127.0.0.1:8765'+path)
   click=lambda a,id='':p.locator('[data-a="'+a+'"]'+('[data-id="'+id+'"]' if id else '')).first.click()
   submit=lambda:p.locator('dialog form button.primary').click()
   shot=lambda key:p.screenshot(path='/tmp/'+key+'.png',full_page=True)
   go('/review?key=qa-local');click('demo','owner');p.wait_for_selector('#content')
   go('/?ops='+club)
   click('page','hier');shot('org3')
   click('page','programs');shot('prog3')
   click('core-focus');shot('output3')
   click('page','builder');click('core-select');p.wait_for_selector('[data-a=core-release]');shot('builder3')
   click('core-down');p.wait_for_selector('[data-a=core-release]');click('core-release')
   p.locator('[name=final]').check();submit();p.wait_for_selector('[data-a=core-report]');shot('saved3')
   click('page','builder');click('core-empty');p.locator('[data-select]').first.check();p.wait_for_selector('[data-a=core-cert3]');click('core-cert3');submit()
   p.wait_for_selector('[data-a=core-report]');click('page','programs');click('core-program')
   for k,v in dict(title='ملتقى التصميم',ptype='ملتقى',term='الثاني',year='1448',day='2027-01-15').items():p.locator('dialog [name='+k+']').fill(v)
   submit();p.wait_for_selector('[data-a=core-output]');click('core-output');shot('form3')
   p.locator('dialog [name=title]').fill('ملخص النشاط');p.locator('dialog [name=field]').fill('brief');p.locator('dialog [name=assignee]').select_option('person:student');submit();p.wait_for_selector('[data-a=core-remind]')
   p.set_viewport_size({'width':390,'height':844})
   for k in ['hier','programs','builder','library']:
    click('page',k);assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),k
   shot('mobile3')
   assert not errors,errors
   print('PASS browser program, output, selection, order, approval, certificates, mobile')
   browser.close()
 finally:srv.terminate();srv.wait()
if __name__=='__main__':
 test_case(0)
 test_browser(one(connect(),"SELECT id FROM clubs WHERE name='نادي الأفق'")['id'])
