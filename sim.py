"""يبني المحاكي: نسخة ساكنة من الموقع نفسه، ولوحته بشريطها الجانبي وبيانات توضيحية."""
from pathlib import Path
import integrate
def build():
    s=integrate.render(sim=True)
    return s.replace("connect-src 'self'; form-action 'self'","connect-src 'none'; form-action 'none'")
if __name__=='__main__':
    out=Path('../Nasj-محاكي.html');out.write_text(build());print(out,out.stat().st_size)
