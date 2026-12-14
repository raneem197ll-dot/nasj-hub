# النشر خطوة خطوة
**لا تنفذوا شيئًا هنا قبل قرار النشر.** ابدؤوا دائمًا بـ staging (موقع تجربة)، ثم production.

## مرة واحدة
1. ثبّتوا Node 22 من nodejs.org، وفكّوا ملف المشروع، وافتحوا الطرفية داخل `cf`.
2. `npm install` ثم `npx wrangler login` (يفتح Cloudflare في المتصفح). ابقوا على **الخطة المجانية**.
3. أنشئوا القاعدة والمخزن، وانسخوا المعرّف الذي يظهر إلى مكانه في `wrangler.jsonc` بدل `REPLACE_AFTER_CREATE`:

        npx wrangler d1 create nasj-staging
        npx wrangler kv namespace create nasj-staging-files

4. معرّف Google: console.cloud.google.com ← مشروع جديد ← APIs & Services ← OAuth consent screen ثم Credentials ← Create OAuth client ID ← Web application.
   في Authorized JavaScript origins ضعوا رابط الموقع. انسخوا Client ID إلى `GOOGLE_CLIENT_ID`. (لا يلزم Client secret.)
5. في `NASJ_URL` ضعوا رابط الموقع نفسه بالضبط (دون / في آخره). أي اختلاف = كل الأزرار تُرفض.

## النشر على staging
    npm test
    npm run deploy:staging
ثم أنشئوا حساب المؤسسة:

    npm run invite -- --env staging your-name@gmail.com

افتحوا الموقع ← دخول ← Google ← «مؤسسة» ← ألصقوا الرمز.

## قائمة الفحص على staging (قبل الإنتاج)
- [ ] دخول Google على اللابتوب والآيفون
- [ ] إنشاء نادٍ، طلب قيادة، اعتماده
- [ ] رفع ملف 1 م.ب ثم 5 م.ب
- [ ] إصدار 100 شهادة وتنزيلها من الجوال، ومسح QR
- [ ] إصدار 1000 شهادة والتأكد من عدم ظهور خطأ 1102 (حد المعالج)
- [ ] تصدير Excel وPDF واستيراد ملف ردود حقيقي من Google Forms

الترحيل `0006` يطبَّق تلقائيًا ضمن أمر النشر. خذوا نسخة احتياطية قبله.
- [ ] قائمة الحسابات في `AUTH_AUDIT.md` كاملة
- [ ] صفحة «حالة النظام»، ونسخة احتياطية ثم استعادتها

## الإنتاج و nasjhub.com
1. كرروا الخطوة 3 باسم `nasj` و `nasj-files`، ومعرّف Google برابط `https://nasjhub.com`.
2. النطاق في حسابكم على Cloudflare. تأكدوا في DNS أنه لا يوجد سجل قديم للاسم الجذر تحتاجونه.
3. `npm run deploy:production`. يربط `nasjhub.com` وشهادة HTTPS تلقائيًا.
4. ادعوا حساب المؤسسة: `npm run invite -- --env production name@gmail.com`

## التحديث لاحقًا والرجوع
- قبل أي تحديث للإنتاج: نسخة احتياطية.
- الرجوع للإصدار السابق: `npx wrangler rollback --env production` (يرجع الكود فقط، لا القاعدة).

## GitHub
- **لا ترفعوا هذا الفرع إلى المستودع العام.** أنشئوا مستودعًا خاصًا ثم:

        git remote add private <رابط المستودع الخاص>
        git push private cloudflare-migration

- `cf-test.yml` يشغّل الاختبارات فقط. `cf-deploy.yml` يدوي، ولا يظهر زره إلا بعد دمجه في الفرع الرئيسي للمستودع الخاص.
- للنشر من GitHub: أسرار `CLOUDFLARE_API_TOKEN` و`CLOUDFLARE_ACCOUNT_ID`، وبيئة `production` بموافقة إلزامية (قد تتطلب خطة GitHub مدفوعة في المستودع الخاص، وبدونها انشروا من الطرفية).
