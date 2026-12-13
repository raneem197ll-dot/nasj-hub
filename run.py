import os,threading,webbrowser
from pathlib import Path
os.chdir(Path(__file__).parent)
os.environ.update(NASJ_DEMO='1',NASJ_DB='private/demo.sqlite',NASJ_URL='http://127.0.0.1:8765')
from seed import *
import uvicorn
if __name__=='__main__':
 import build
 os.environ['NASJ_REVIEW_KEY']=secrets.token_urlsafe(32)
 from bootstrap import bootstrap
 bootstrap()
 if not os.getenv('HEADLESS'):threading.Timer(2,lambda:webbrowser.open(os.environ['NASJ_URL']+'/review?key='+os.environ['NASJ_REVIEW_KEY'])).start()
 uvicorn.run('app:app',host='127.0.0.1',port=8765,proxy_headers=False,access_log=False)
