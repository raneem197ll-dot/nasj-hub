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
  import json
  screens={}
  def capture(key):
   p.wait_for_timeout(170)
   screens[key]=p.locator('#ops').inner_html()
   for width in [1360,390,320]:
    p.set_viewport_size({'width':width,'height':950})
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),(key,width)
    if width!=320:p.screenshot(path=f'/tmp/{key}{width}.png',full_page=True)
   p.set_viewport_size({'width':1360,'height':950})
  click=lambda a:p.locator(a).first.click()
  for role in ['multi','founder']:
   go('/review?key=qa-local');click('[data-id='+role+']')
   if role=='multi':p.wait_for_timeout(800);go('/?view=overview&hub=my')  # الرئيسية صارت لوحة الطالب؛ الأدوار في hub=my
   p.wait_for_selector('.cards7')
   capture(role)
   if role=='multi':
    assert p.locator('.role7').count()==3
    p.locator('#find7').fill('ينبع')
    assert p.locator('article:visible').count()==1
    click('.role7:has-text("قائدة ينبع")')
    p.wait_for_selector('#scope')
    assert 'ينبع' in p.locator('#scope option:checked').inner_text()
    capture('yanbu')
    click('.top7 a[href*=hub]');p.wait_for_selector('.cards7')
   else:
    for tab in ['accounts','firms','history','requests','overview']:
     click('[data-id='+tab+']')
     capture(tab)
    click('.cards7 .primary')
    p.wait_for_selector('#scope')
    capture('club')
    click('[data-a=settings]')
    p.locator('dialog [name=title]').fill('اختبار تغيير الاسم')
    click('dialog form button.primary')
    p.wait_for_selector('#club option:checked:has-text("اختبار")',state='attached')
    go('/?view=overview');click('[data-a=fix-restore]')
    p.fill('textarea','تصحيح تجريبي')
    click('dialog .primary')
    p.wait_for_selector('[data-a=fix-restore]',state='detached')
    assert 'اختبار تغيير الاسم' not in p.inner_text('body')
  Path('/tmp/shots7.json').write_text(json.dumps(screens,ensure_ascii=False))
  print('PASS responsive, switch club and unit, founder edit and restore')
finally:
 srv.terminate();srv.wait()
