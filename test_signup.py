import os,tempfile
os.environ['NASJ_DB']=tempfile.mktemp();os.environ['NASJ_DEMO']='0';os.environ.pop('NASJ_STRICT_SIGNUP',None)
from store import init;init()
from fastapi.testclient import TestClient
from app import app
def go(**k):
 d=dict(name='نورة محمد الحربي',email='noura.h@gmail.com',password='Nasj@2026pass',kind='student');d.update(k);d.setdefault('confirm',d['password'])
 return TestClient(app,headers={'X-Nasj':'1'}).post('/api/signup',json=d)
for bad in [dict(name='نورة'),dict(name='نورة محمد'),dict(name='نورة محمد 123'),dict(email='n@yahoo.com'),dict(email='n@gmail.com.evil.io'),
  dict(password='short@A1'),dict(password='alllowercase@1'),dict(password='NoSymbols12345'),dict(password='NoDigits@@@@Aa'),dict(confirm='Nasj@2026pasX')]:
 assert go(**bad).status_code==422,bad
assert go(kind='founder').status_code==403 and go(kind='company').status_code==403
assert go().status_code==200
print('PASS signup: triple name, gmail, strong password, confirm, founder needs invite')
