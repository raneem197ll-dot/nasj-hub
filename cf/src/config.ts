// إعدادات المنصة: مفاتيح تشغيل وطوارئ بإصدارات يمكن الرجوع إليها. لا كود ولا أسرار.
import { Env, Fail, need, one, txt } from './http'

export const FEATURES: Record<string, string> = {
  certificates: 'إصدار الشهادات', uploads: 'رفع الملفات', imports: 'استيراد البيانات', exports: 'تصدير البيانات', registration: 'التسجيل في الأنشطة', reports: 'التقارير', hackathons: 'قسم الهاكاثونات (قريبًا)',
}
export interface Config { maintenance: boolean; signup: boolean; notice: string; features: Record<string, { on: boolean; clubs: string[] }> }
export function clean(v: any): Config {
  need(v && typeof v === 'object', 'إعدادات غير صالحة', 422)
  const features: Config['features'] = {}
  for (const k of Object.keys(FEATURES)) {
    const f = v.features?.[k] ?? {}, clubs = f.clubs ?? []
    need(Array.isArray(clubs) && clubs.length <= 50, 'حتى ٥٠ ناديًا للخاصية', 422)
    features[k] = { on: f.on !== false, clubs: clubs.map((c: unknown) => txt(c, 40)) }
  }
  return { maintenance: v.maintenance === true, signup: v.signup !== false, notice: txt(v.notice ?? '', 300, false).replace(/[<>]/g, ''), features }
}
export async function read(env: Env): Promise<Config> {
  const r = await one<{ value: string }>(env.DB, "SELECT value FROM platform_settings WHERE key='config'")
  return clean(r ? JSON.parse(r.value) : {})
}
/** خاصية متوقفة تبقى متاحة للأندية المستثناة (إطلاق تدريجي). */
export function allow(c: Config, feature: string, club = '') {
  const f = c.features[feature]
  if (f && !f.on && !f.clubs.includes(club)) throw new Fail(503, `«${FEATURES[feature]}» موقوف مؤقتًا من إدارة المنصة`)
}
