from seed import *
def bootstrap():
 sample=ROOT/'Example.sqlite'
 if TEST and sample.exists() and not Path(DB).exists() and Path(DB).name.startswith('demo'):
  Path(DB).parent.mkdir(parents=True,exist_ok=True)
  with sqlite3.connect(sample) as src,sqlite3.connect(DB) as target:src.backup(target)
  src.close();target.close()
 init()
 with connect() as db:
  if not one(db,'SELECT id FROM users'):seed(db)
  for club in rows(db,'SELECT id FROM clubs'):archive(db,club['id'],demo_folders)
  setup_demo(db)
if __name__=='__main__':bootstrap()
