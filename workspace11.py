"""Local workspace only. No fixtures, review bypass or external network binding."""
import os,webbrowser,threading,re
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
os.environ.update(NASJ_DEMO='0',NASJ_DB='private/workspace11.sqlite',NASJ_URL='http://127.0.0.1:8766')
from store import init,connect,one
from invite import issue
if __name__=='__main__':
 import uvicorn,build
 from setup11 import setup
 setup()
 if not os.getenv('HEADLESS'):threading.Timer(2,lambda:webbrowser.open(os.environ['NASJ_URL'])).start()
 uvicorn.run('app:app',host='127.0.0.1',port=8766,proxy_headers=False,access_log=False)
