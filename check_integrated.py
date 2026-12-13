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
  p.on('pageerror',lambda e:print('ERR',str(e)[:130]))
  click=lambda css:p.locator(css).first.click()
  go('/review?key=qa-local')
  click('[data-id=owner]')
  p.wait_for_selector('#scope')
  click('[data-a=settings]')
  p.locator('#ops dialog [name=title]').fill('اختبار نسج هب')
  click('#ops dialog .primary')
  p.wait_for_selector('#club option:checked:has-text("اختبار")',state='attached')
  print(p.url,flush=True);p.reload();p.wait_for_timeout(650);print(p.url,p.locator(".nativeTabs").count(),p.locator("#ops").count(),flush=True);p.wait_for_selector('#club option:checked:has-text("اختبار")',state='attached')
  for k in ['hier','members','programs','builder','cert','document','points','studio','file']:
   click('#ops aside [data-id='+k+']')
   print(k,p.locator('#content').inner_text()[:25],flush=True)
  for width in [390,320]:
   p.set_viewport_size({'width':width,'height':850})
   click('[data-a=menus7]'); click('dialog [data-id=home]')
   print('width',width,p.locator('#ops').bounding_box(),p.locator('#ops').evaluate('e=>[e.scrollWidth,e.clientWidth]'))
   p.screenshot(path=f'/tmp/mobile{width}9.png')
  click('[data-a=logout]');click('[data-id=founder]');click('[data-a=fix-restore]')
  p.locator('#ops textarea').fill('اختبار');click('#ops dialog .primary');p.wait_for_selector('[data-a=fix-restore]',state='detached')
  print('saved and restored')
  p=browser.new_page();p.set_default_timeout(3500)
  go('/?view=overview&tools=1&hub=my');click('[data-a=gate-signup]')
  for key,value in dict(name='ريم أحمد الحربي',email='local@gmail.com',studentId='543',password='Nasj@2026pass',confirm='Nasj@2026pass').items():p.locator('#ops [name='+key+']').fill(value)
  click('.gSubmit');click('[data-a=close]');click('[data-a=lead-apply]')
  p.locator('#ops textarea').fill('مرجع');click('#ops dialog .primary')
  p.wait_for_selector('[data-a=lead-cancel]');print('signup + apply OK')
finally:
 srv.terminate();srv.wait()
