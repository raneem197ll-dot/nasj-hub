// مساعد المقيّم والمنشئ: قواعد محلية فقط. لا يُرسل أي نص خارج الخادم، ولا يقرر نتيجة.
const PROVIDER = 'مساعد محلي بقواعد ثابتة، وليس نموذج ذكاء اصطناعي'
export const TEXT_EXT = new Set(['txt', 'md', 'csv', 'py', 'js', 'java', 'c', 'cpp', 'css', 'html', 'json', 'sql', 'ipynb'])
const STOP = new Set('من في على إلى عن مع أو و ثم أن إن لا ما هو هي هذا هذه ذلك التي الذي كل قد تم بين عند the a an of to and or for in on with is are be'.split(' '))

function words(s: unknown): string[] {
  const clean = String(s).toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  return (clean.match(/[0-9a-z؀-ۿ]+/g) ?? [])
    .map(w => (w.startsWith('ال') && w.length > 4 ? w.slice(2) : w)).filter(w => w.length > 2 && !STOP.has(w))
}
const NEEDS: Record<string, string[]> = { sheet: ['xlsx', 'csv'], design: ['png', 'jpg', 'jpeg', 'webp', 'pdf'], video: ['mp4', 'mov', 'webm'],
  code: ['py', 'js', 'java', 'c', 'cpp', 'html', 'css', 'sql', 'ipynb', 'zip'], file: ['pdf', 'docx', 'pptx', 'zip', 'txt', 'md'] }
const LABEL: Record<string, string> = { sheet: 'جدول', design: 'تصميم', video: 'فيديو', code: 'كود', file: 'ملف' }

export function assist(deliver: string, criteria: string[], text: string, types: string[], files: string[], links: string[]) {
  const have = new Map<string, number>()
  for (const w of words(text)) have.set(w, (have.get(w) ?? 0) + 1)
  const sentences = text.split(/(?<=[.!؟?])\s+|\n+/).map(s => s.trim()).filter(s => s.length > 25)
  const score = (s: string) => { const w = words(s); return [...new Set(w)].reduce((n, x) => n + (have.get(x) ?? 0), 0) / (1 + w.length) }
  const summary = sentences.slice(0, 60).map(s => [score(s), s] as const).sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1])
  const match = (deliver ?? '').split(/[\n؛]+/).filter(r => r.trim().length > 5).slice(0, 12).map(r => r.replace(/^[ \-•*0-9.)]+|[ \-•*]+$/g, '')).map(item => {
    const w = [...new Set(words(item))]
    return { item, found: w.length > 0 && w.filter(x => have.has(x)).length / w.length >= 0.4 }
  })
  const kinds = new Set(files.map(f => f.split('.').pop()!.toLowerCase()))
  const missing: string[] = []
  for (const t of types) {
    if (NEEDS[t] && !NEEDS[t].some(k => kinds.has(k)) && !(['design', 'video', 'code'].includes(t) && links.length)) missing.push('لم يُرفق ' + LABEL[t])
    if (t === 'text' && words(text).length < 30) missing.push('النص قصير جدًا')
    if (t === 'link' && !links.length) missing.push('لا يوجد رابط')
  }
  const suggestions = criteria.flatMap((name, i) => {
    const w = words(name)
    return w.length && !w.some(x => have.has(x)) ? [{ criterion: i, text: `لم أجد ذكرًا صريحًا لـ«${name}». تحققوا من العمل، وإن غاب فاطلبوا توضيحه.` }] : []
  })
  return { provider: PROVIDER, words: text.split(/\s+/).filter(Boolean).length, links: links.length, summary, match, missing, suggestions }
}

type Template = { name: string; title: string; deliver: string; types: string[]; skills: string[]; level: string; effort: string; rubric: [string, number][] }
export const TEMPLATES: Record<string, Template> = {
  business: { name: 'أعمال وتسويق', title: 'خطة نمو لمنتج', deliver: 'تحليل الفئة المستهدفة\nثلاث قنوات مع ميزانية\nمؤشرات قياس', types: ['file', 'sheet'], skills: ['التسويق', 'تحليل البيانات'], level: 'متوسط', effort: '٤ ساعات', rubric: [['فهم الجمهور', 30], ['واقعية الخطة', 40], ['مؤشرات القياس', 30]] },
  finance: { name: 'مالية ومحاسبة', title: 'تحليل قوائم مالية', deliver: 'جدول النسب المالية\nتفسير التغيرات\nتوصية مدعومة', types: ['sheet', 'text'], skills: ['التحليل المالي', 'المحاسبة'], level: 'متوسط', effort: '٣ ساعات', rubric: [['صحة الحساب', 40], ['تفسير النتائج', 35], ['التوصية', 25]] },
  design: { name: 'تصميم وتجربة مستخدم', title: 'تحسين تجربة شاشة', deliver: 'المشكلة الحالية\nنموذج مقترح\nمبررات القرارات', types: ['design', 'link'], skills: ['تجربة المستخدم', 'التصميم'], level: 'متوسط', effort: '٥ ساعات', rubric: [['فهم المستخدم', 25], ['سهولة الاستخدام', 35], ['التنفيذ البصري', 25], ['تبرير القرارات', 15]] },
  code: { name: 'برمجة وبيانات', title: 'حل برمجي لمشكلة', deliver: 'الكود مع تعليمات التشغيل\nاختبارات أساسية\nشرح القرارات', types: ['code', 'text'], skills: ['البرمجة', 'حل المشكلات'], level: 'متوسط', effort: '٦ ساعات', rubric: [['صحة الحل', 50], ['وضوح الكود', 25], ['الاختبارات', 25]] },
  engineering: { name: 'هندسة وعمليات', title: 'تحسين عملية تشغيلية', deliver: 'مخطط العملية الحالية\nنقاط الهدر\nالعملية المقترحة وأثرها', types: ['file', 'design'], skills: ['تحسين العمليات', 'التفكير المنهجي'], level: 'متقدم', effort: '٦ ساعات', rubric: [['تشخيص العملية', 35], ['جدوى الحل', 40], ['قياس الأثر', 25]] },
  health: { name: 'صحة', title: 'خطة توعية صحية', deliver: 'الفئة المستهدفة\nالرسائل ومصادرها\nخطة القياس', types: ['file', 'text'], skills: ['التوعية الصحية', 'التواصل'], level: 'مبتدئ', effort: '٣ ساعات', rubric: [['دقة المحتوى ومصادره', 45], ['ملاءمة الجمهور', 30], ['خطة القياس', 25]] },
  media: { name: 'إعلام ومحتوى', title: 'حملة محتوى قصيرة', deliver: 'الفكرة والرسالة\nفيديو أو لوحة قصصية\nخطة النشر', types: ['video', 'file'], skills: ['صناعة المحتوى', 'التواصل'], level: 'مبتدئ', effort: '٤ ساعات', rubric: [['وضوح الرسالة', 35], ['جودة التنفيذ', 40], ['خطة النشر', 25]] },
}

export function draft(brief: string, sector: string, t: Template) {
  const first = brief.trim().split(/[.\n؟!]/)[0].slice(0, 80)
  return { provider: PROVIDER, title: first || t.title,
    details: `السياق:\n${brief.trim()}\n\nالمطلوب منك:\n١. حدّد المشكلة والمستفيد.\n٢. اعرض البيانات أو الافتراضات التي استندت إليها.\n٣. قدّم حلًا قابلًا للتنفيذ مع أولوياته.\n٤. اذكر كيف يُقاس النجاح.\n\nقطاع العمل: ${sector || 'عام'}`,
    deliver: t.deliver, types: t.types, skills: t.skills, rubric: t.rubric, effort: t.effort, level: t.level }
}
