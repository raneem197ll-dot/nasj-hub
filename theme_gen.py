"""يولّد public/olive.css وpublic/olive-shadow.css من ألوان الأصل الفاتحة.
كل قاعدة لون تأخذ نسخة داكنة زيتية بنفس ترتيب الأولوية، فلا فلاتر ولا طبقات فوق الألوان.
التشغيل: python theme_gen.py  (يستدعيه build.py)"""
import re, colorsys
from pathlib import Path
import tinycss2

T = dict(bg='#131017', surface='#1A1620', card='#211C29', raised='#2B2535', border='#3A3247',
         accent='#F08761', fill='#B04A24', text='#F5F2F8', muted='#BCB3C9')
NAMED = {'white': (255,255,255,1.0), 'black': (0,0,0,1.0)}
COLOR = re.compile(r'#[0-9a-fA-F]{3,8}\b|(?:rgba?|hsla?)\((?:[^()]|\([^()]*\))*\)|(?<![-\w])(?:white|black)(?![-\w])')
VAR = re.compile(r'var\((--[\w-]+)(?:,([^()]*(?:\([^()]*\))?[^()]*))?\)')

def parse(c):
    c = c.strip().lower()
    if c in NAMED: return NAMED[c]
    if c.startswith('#'):
        h = c[1:]
        if len(h) in (3,4): h = ''.join(x*2 for x in h)
        if len(h) not in (6,8): return None
        return (int(h[0:2],16), int(h[2:4],16), int(h[4:6],16), int(h[6:8],16)/255 if len(h)==8 else 1.0)
    n = re.findall(r'-?[\d.]+%?', c)
    if len(n) < 3 or 'var(' in c: return None
    val = lambda v, scale: float(v[:-1])/100*scale if v.endswith('%') else float(v)
    a = val(n[3],1) if len(n) > 3 else 1.0
    if c.startswith('hsl'):
        r,g,b = colorsys.hls_to_rgb(float(n[0].rstrip('%'))/360, val(n[2],1), val(n[1],1))
        return (r*255, g*255, b*255, a)
    return (val(n[0],255), val(n[1],255), val(n[2],255), a)

def alpha(hexcolor, a):
    if a >= .995: return hexcolor
    r,g,b = (int(hexcolor[i:i+2],16) for i in (1,3,5))
    return f'rgba({r},{g},{b},{round(a,3)})'

def status_hue(h, s):
    """أحمر وبرتقالي وأخضر الحالات تبقى دلالتها؛ الأزرق والبنفسجي والوردي تصير زيتية."""
    deg = h*360
    return s > .28 and (deg < 55 or deg >= 345 or 90 <= deg < 165)

def tone(h, l, s):
    r,g,b = colorsys.hls_to_rgb(h, l, s)
    return '#%02x%02x%02x' % (round(r*255), round(g*255), round(b*255))

def remap(color, role):
    p = parse(color)
    if not p: return color
    r,g,b,a = p
    if a == 0: return color
    h,l,s = colorsys.rgb_to_hls(r/255, g/255, b/255)
    if role == 'shadow':
        return f'rgba(0,0,0,{round(min(a*1.8, .55),3)})'
    if role == 'bg':
        if status_hue(h,s) and l < .9:      # الدرجات الكريمية زينة وليست حالة
            return alpha(tone(h, .19 if l > .7 else .34, min(s,.45)), a)
        if l >= .995: return alpha(T['card'], a)
        if l >= .955: return alpha(T['surface'], a)
        if l >= .80:  return alpha(T['raised'], a)
        if l >= .66:  return alpha(T['border'], a)
        if l >= .30:  return alpha(T['fill'], a)          # أزرار وتعبئات ملوّنة، نص أبيض فوقها
        return alpha(T['raised'], a)
    if role == 'border':
        if status_hue(h,s): return alpha(tone(h, .45, min(s,.45)), a)
        if l >= .62: return alpha(T['border'], a)
        return alpha(T['accent'] if s > .25 else '#5d5270', a)
    # text
    if status_hue(h,s): return alpha(tone(h, max(.70, min(l,.85)), min(s,.60)), a)
    if l >= .85: return alpha(T['text'], a)
    if l <= .30: return alpha(T['text'], a)
    hue = h*360
    if s > .35 and .30 < l < .68 and 200 <= hue < 345: return alpha(T['accent'], a)
    return alpha(T['muted'], a)

def role_of(prop):
    if prop.startswith('--'):
        n = prop[2:]
        if re.search(r'shadow', n): return 'shadow'
        if re.search(r'line|border|ring|stroke', n): return 'border'
        if re.search(r'bg|surface|card|paper|well|panel|fill|soft|tint|wash|veil', n): return 'bg'
        return 'text'
    if 'shadow' in prop: return 'shadow'
    if prop.startswith('background') or prop in ('--tw-gradient-from','--tw-gradient-to'): return 'bg'
    if prop.startswith(('border','outline','column-rule')): return 'border'
    if prop in ('color','fill','stroke','caret-color','accent-color','-webkit-text-fill-color','text-decoration-color','stop-color'): return 'text'
    return None

def convert(value, role, variables):
    def var(m):
        name = m[1]
        light = variables.get(name)
        if light and COLOR.fullmatch(light.strip()):
            return remap(light.strip(), role)
        return m[0]
    had_var = bool(VAR.search(value))
    out = VAR.sub(var, value) if role in ('bg','border','text') else value
    out2 = COLOR.sub(lambda m: m[0] if had_var and m[0] not in value else remap(m[0], role), out)
    return out2

def split_selectors(sel):
    out, depth, cur = [], 0, ''
    for ch in sel:
        depth += ch in '([' 
        depth -= ch in ')]'
        if ch == ',' and not depth: out.append(cur); cur = ''
        else: cur += ch
    return [x.strip() for x in out + [cur] if x.strip()]

def scope(sel, shadow):
    if shadow:
        if sel in (':root', ':host', 'html', 'body'): return ':host([data-night])'
        return ':host([data-night]) ' + sel
    if sel.startswith(':root'): return 'html[data-theme=dark]' + sel[5:]
    if re.match(r'html(?![-\w])', sel): return 'html[data-theme=dark]' + sel[4:]
    if sel.startswith(('[data-theme', ':host')): return None
    if sel.startswith('.nasj-'): return 'html[data-theme=dark]' + sel   # صنف على عنصر html نفسه
    return 'html[data-theme=dark] ' + sel

def walk(rules, variables, shadow):
    out = []
    for rule in rules:
        if rule.type == 'qualified-rule':
            selector = tinycss2.serialize(rule.prelude).strip()
            if 'data-theme' in selector: continue            # قواعد الداكن القديمة لا تُورَّث
            decls = []
            for d in tinycss2.parse_declaration_list(rule.content, skip_comments=True, skip_whitespace=True):
                if d.type != 'declaration': continue
                name = d.name if d.name.startswith('--') else d.lower_name
                role = role_of(name)
                if not role: continue
                value = tinycss2.serialize(d.value).strip()
                new = convert(value, role, variables)
                # نعيد كتابة كل خاصية لون حتى لا تتغير أولوية القواعد فيما بينها
                decls.append(f'{name}:{new}{"!important" if d.important else ""}')
            if decls:
                sels = [scope(x, shadow) for x in split_selectors(selector)]
                sels = [x for x in sels if x]
                if sels: out.append(','.join(sels) + '{' + ';'.join(decls) + '}')
        elif rule.type == 'at-rule' and rule.lower_at_keyword in ('media','supports','layer','container') and rule.content:
            pre = tinycss2.serialize(rule.prelude).strip()
            if 'print' in pre: continue
            inner = walk(tinycss2.parse_rule_list(rule.content, skip_comments=True, skip_whitespace=True), variables, shadow)
            if inner: out.append(f'@{rule.lower_at_keyword} {pre}{{{"".join(inner)}}}')
    return out

def sources():
    s = Path('published.html').read_text(encoding='utf-8')
    main = s[s.index('<style>')+7:s.index('</style>')]
    main = re.sub(r'@font-face\{[^}]*\}', '', main)
    i = s.index('gI=`') + 4
    shadow = s[i:s.index('`', i)]
    extra = '\n'.join(Path('public', f'{k}.css').read_text(encoding='utf-8') for k in ('ops','gate','hub','firm','native','review9'))
    return main, shadow, extra

def variables_of(css):
    found = {}
    for name, value in re.findall(r'(--[\w-]+)\s*:\s*([^;{}]+)', css):
        found.setdefault(name, value.replace('!important','').strip())
    return found

def generate():
    main, shadow, extra = sources()
    parse_rules = lambda c: tinycss2.parse_stylesheet(c, skip_comments=True, skip_whitespace=True)
    light = walk(parse_rules(main), variables_of(main), False) + walk(parse_rules(extra), variables_of(main+extra), False)
    base = Path('public/olive-base.css').read_text(encoding='utf-8')
    Path('public/olive.css').write_text(''.join(light) + '\n' + base, encoding='utf-8')
    ring = ':host([data-night]) circle.ring-fg{stroke:#F08761}'  # لون الحلقة مكتوب كخاصية SVG في الأصل
    Path('public/olive-shadow.css').write_text(''.join(walk(parse_rules(shadow), variables_of(shadow), True)) + '\n' + ring, encoding='utf-8')
    return len(light)

if __name__ == '__main__':
    print('rules', generate())
