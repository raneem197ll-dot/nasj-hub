# نَسْج هب على Cloudflare

نسخة الترحيل (Workers + D1 + KV). **لم تُنشر بعد.** نسخة v25 في جذر المشروع باقية كما هي.

| تريدون | افتحوا |
|---|---|
| ما الذي يعمل وما الذي لم يُنقل | `STATUS.md` |
| النشر وربط GitHub والنطاق | `DEPLOYMENT.md` |
| دليل إدارة المنصة | `ADMIN_GUIDE.md` |
| النسخ الاحتياطي والاستعادة | `BACKUP_AND_RECOVERY.md` |
| تدقيق الحسابات واستمرارية البيانات | `AUTH_AUDIT.md` |
| البنية · الأمان · التكلفة · الاختبارات | `ARCHITECTURE.md` · `SECURITY.md` · `COSTS.md` · `TEST_REPORT.md` |

## التشغيل محليًا (يتطلب Node 22)
    npm install
    npm test                 # اختبارات الخادم
    npm run test:certificates # قياس إصدار 50 إلى 1000 شهادة
    npm run migrate:local
    npm run dev              # http://127.0.0.1:8787

الدخول يحتاج معرّف Google في `.dev.vars` (انسخوا `.dev.vars.example`) مع إضافة `http://127.0.0.1:8787` في إعدادات Google.

`npm run build` يأخذ الواجهة من `../public`، لذلك يجب أن يبقى مجلد `cf` داخل المشروع الكامل.
