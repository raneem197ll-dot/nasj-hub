"""هوية نسج من الشعار: بنفسجي #2E174A وبرتقالي #E25D36.
recolor() ينقل ألوان الأصل الزرقاء إلى البنفسجي، والفيروزية إلى البرتقالي، ويُبقي ألوان الحالات.
clubs() يقرأ محتوى الأندية الرسمي (مصدر واحد للواجهة والخادم)."""
import re, json, base64, colorsys
from pathlib import Path

PURPLE_HUE = 265/360
ORANGE_HUE = 14/360
ROOT = Path(__file__).resolve().parent

def shift(r, g, b):
    h, l, s = colorsys.rgb_to_hls(r/255, g/255, b/255)
    deg = h*360
    if s < .08 or l > .995 or l < .005: return r, g, b
    if 205 <= deg < 345 or (200 <= deg < 205):           # أزرق وبنفسجي: بنفسجي الشعار
        h = PURPLE_HUE
        if .3 < l < .65 and s > .25: l *= .84
    elif 165 <= deg < 200:                               # فيروزي: برتقالي الشعار
        h = ORANGE_HUE
        if l < .6: s = min(.78, s*1.5); l = min(.56, l*1.15)
    else:
        return r, g, b
    return tuple(round(v*255) for v in colorsys.hls_to_rgb(h, l, s))

HEX = re.compile(r'#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?(?![0-9a-zA-Z_-])')
RGB = re.compile(r'rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(,\s*[\d.]+\s*)?\)')

def recolor(text):
    def hx(m):
        h = m.group(1)
        return '#%02x%02x%02x' % shift(int(h[:2], 16), int(h[2:4], 16), int(h[4:], 16)) + (m.group(2) or '')
    def fn(m):
        r, g, b = shift(int(m[1]), int(m[2]), int(m[3]))
        return ('rgba' if m[4] else 'rgb') + f'({r},{g},{b}{(m[4] or "").strip()})'
    return RGB.sub(fn, HEX.sub(hx, text))

# خطوط موقع التذاكر: Reem Kufi للعناوين وAlmarai للنصوص، مضمّنة دون طلبات خارجية
OLD_FONTS = {'"Thmanyah Serif Display"': '"Reem Kufi"', 'Alexandria': 'Reem Kufi',
             'IBM Plex Sans Arabic': 'Almarai', 'Thmanyah Sans': 'Almarai'}
FACE = re.compile(r'@font-face\s*\{\s*font-family:\s*\\?["\']?(?:Alexandria|IBM Plex Sans Arabic|Thmanyah [A-Za-z ]+)[^}]*\}')
ARABIC = 'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC'
LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'

def font_css():
    out = []
    for family, slug, weight, span in [('Reem Kufi', 'reem-kufi', 700, '400 900'), ('Almarai', 'almarai', 400, '100 500'),
                                       ('Almarai', 'almarai', 700, '600 700'), ('Almarai', 'almarai', 800, '800 900')]:
        for subset, rng in [('arabic', ARABIC), ('latin', LATIN)]:
            b = base64.b64encode((ROOT/'public'/'brand'/'fonts'/f'{slug}-{subset}-{weight}-normal.woff2').read_bytes()).decode()
            out.append(f'@font-face{{font-family:"{family}";font-weight:{span};font-display:swap;'
                       f'src:url(data:font/woff2;base64,{b}) format("woff2");unicode-range:{rng}}}')
    return ''.join(out)

def refont(text):
    text = FACE.sub('', text)
    for old, new in OLD_FONTS.items(): text = text.replace(old, new)
    return text

def data_uri(name):
    return 'data:image/png;base64,' + base64.b64encode((ROOT/'public'/'brand'/name).read_bytes()).decode()

def clubs():
    return json.loads((ROOT/'clubs.json').read_text())

def clubs_js():
    data = {k: dict(v, logo=data_uri(k+'.png')) for k, v in clubs().items()}
    return 'window.nasjClubs=' + json.dumps(data, ensure_ascii=False).replace('<', '\\u003c') + ';'
