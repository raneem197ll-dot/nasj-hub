from store import *
def issue(db,email):
 code=secrets.token_urlsafe(32)
 db.execute("DELETE FROM founder_invites WHERE email=? AND person IS NULL",(email,))
 db.execute("INSERT INTO founder_invites VALUES(?,?,?,NULL)",(digest(code),email,now()+1800))
 return code
if __name__=='__main__':
 import sys
 init()
 with connect() as db:
  email=sys.argv[1].strip().lower()
  if one(db,'SELECT id FROM users WHERE email=?',email):raise SystemExit('البريد مسجل مسبقًا')
  print(issue(db,email))
