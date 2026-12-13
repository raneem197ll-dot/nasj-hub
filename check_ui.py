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
  go('/?view=overview&hub=my');p.wait_for_timeout(800);print('nav',p.locator('.hub-link').count())
  p.screenshot(path='/tmp/front.png')
  p.set_viewport_size({'width':390,'height':844});p.wait_for_timeout(500);p.screenshot(path='/tmp/mobile.png');p.set_viewport_size({'width':1380,'height':940})
  p.locator('[data-a=gate-signup]').click()
  for k,v in dict(name='عضوة جديدة',email='test@example.test',studentId='3344',password='local-demo-123456').items():p.locator('form[data-form=gate-signup] [name='+k+']').fill(v)
  p.locator('form[data-form=gate-signup] .gSubmit').click();p.wait_for_selector('[data-a=main]')
  go('/?ops=work');p.wait_for_selector('.sidebar');assert 'تحديات' not in p.locator('body').inner_text()
  p.screenshot(path='/tmp/newuser.png')
  go('/review?key=qa-local')
  click=lambda a,id='':p.locator('[data-a="'+a+'"]'+('[data-id="'+id+'"]' if id else '')).first.click()
  for role in ['student','deputy','supervisor','admin','leader','owner']:
   click('demo',role);p.wait_for_selector('#content')
   for size in [390,1380]:
    p.set_viewport_size({'width':size,'height':940})
    if role=='owner':p.screenshot(path='/tmp/hub'+str(size)+'.png',full_page=True)
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),role
   if role!='owner':click('logout')
  click('page','points');click('points');click('plus');p.screenshot(path='/tmp/score.png');click('close')
  click('page','file')
  for _ in range(4):click('browse',p.locator('.tiles button').first.get_attribute('data-id'))
  p.screenshot(path='/tmp/archive.png')
  click('page','studio');click('draft')
  for k,v in dict(title='معسكر قادة الأندية',due='2027-02-18',content='تحديد الاحتياج التدريبي والتنسيق بين فرعي المدينة وينبع.').items():p.locator('dialog [name='+k+']').fill(v)
  p.locator('dialog [value=other]').check();p.locator('dialog form button').click();click('publish');p.locator('dialog [value^=deputy-]').first.check();p.screenshot(path='/tmp/studio.png');click('close')
  click('page','members');click('grant');p.screenshot(path='/tmp/grant.png');click('close')
  click('import');p.locator('#ops dialog [type=file]').set_input_files({'name':'tasks.csv','mimeType':'text/csv','buffer':'المهمة,المسؤول,الفرع,البرنامج,المهارة,التاريخ\nتحضير العرض,الأستاذ لقمان,ينبع,المجلس المهني,التواصل,2027-01-10'.encode()});p.locator('#ops dialog form button').click();p.wait_for_selector('#ops fieldset');assert p.locator('#ops fieldset [name=target]').input_value()=='leader';p.screenshot(path='/tmp/import.png');click('close')
  click('page','cert');p.locator('[name=file]').set_input_files('Example.pdf');p.locator('[name=people]').fill('سارة أحمد\nنورة علي');p.locator('#ops [value=preview]').click();p.wait_for_selector('#ops iframe');print('cert preview ok')
  click('page','document');click('issue');p.locator('dialog form button').click();p.wait_for_selector('a[href*="verify"]')
  click('logout');click('demo','student');click('page','document');p.wait_for_selector('a[href*="/doc/"]');print('delivery ok');p.screenshot(path='/tmp/delivery.png')
  click('logout');click('demo','owner');click('page','members')
  for id in p.locator('aside button').evaluate_all('els=>els.map(e=>e.dataset.id)'):
   if p.viewport_size['width']<=650:click('menus7');p.locator('dialog [data-a=page][data-id='+id+']').click()
   else:click('page',id)
   p.set_viewport_size({'width':375,'height':850})
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),id;print(id,'ok')
  click('logout');p.wait_for_selector('[data-a=demo]');click('demo','firm');p.wait_for_selector('.focus5')
  print('Company dashboard OK. Run check_company.py for the full review workflow.')
  browser.close()
finally:srv.terminate();srv.wait()
