# RiyadhParks — دليل حدائق الرياض

الموقع: https://riyadhparks.com/ · لوحة المالك: https://admin.riyadhparks.com/admin · [إشعار الخصوصية والتواصل](https://riyadhparks.com/privacy.html).

واجهة الزوار الأساسية على `riyadhparks.com`؛ نسخة `www` وواجهة Pages القديمة تحوّلان الزائر داخل المتصفح مع الحفاظ على المسار واللغة. لوحة الإدارة على `admin.riyadhparks.com` خلف Cloudflare Access بنفس سياسة بريد المالك، والـAPI العام يظل على عنوان Worker. إعدادات DNS وPages وTurnstile تُدار على حساب Cloudflare.

## إحصائيات الاستخدام

Cloudflare Web Analytics مرتبط بمشروع Pages، ويضيف Pages كود القياس عند النشر. تُقرأ الزيارات ومشاهدات الصفحات والأجهزة والمصادر والأداء من لوحة Cloudflare Web Analytics.

لتفاصيل التفاعل افتح لوحة الإدارة ثم «إحصائيات الاستخدام» (`/admin?tab=analytics`). التقرير يعرض فتح تفاصيل الحدائق وضغطات روابط الاتجاهات، وأعلى 10 حدائق لكل نوع، والتوزيع اليومي لفترات 7 أو 30 أو 90 يومًا بتوقيت الرياض. عرض بطاقة حديقة في القائمة وحده لا يُعد فتحًا. هذه أفعال وليست أشخاصًا فريدين أو زيارات فعلية للحديقة.

يُرسل المتصفح نوع الفعل ومعرّف الحديقة فقط إلى `/api/analytics/events`، وتُحفظ عدادات مجمعة حسب اليوم دون سجل زوار أو إحداثيات أجهزة. تُدمج الأفعال المتكررة لنفس الحديقة والنوع خلال 30 ثانية في الصفحة المفتوحة؛ لا يجري التتبع عند إرسال DNT/GPC. تحديد المعدل يستخدم قيمة IP مشتقة مؤقتة منفصلة عن حصة المشاركات. العدادات مؤشرات تقريبية وقد تنقص بسبب أدوات الخصوصية أو الشبكة أو تحديد المعدل؛ ليست مناسبة للفوترة أو عدّ الأشخاص.

عند ترقية قاعدة موجودة، طبّق `worker/migrations/0001_analytics.sql` قبل نشر Worker؛ المخطط الكامل `worker/schema.sql` مناسب لقاعدة جديدة. مهمة التنظيف تحتفظ بآخر 90 يومًا من عدادات التفاعل. إعدادات Web Analytics نفسها تُدار من Cloudflare.

## اللغة والمظهر

زر اللغة يبدّل بين العربية والإنجليزية مع اتجاه RTL/LTR، وزر المظهر يبدّل بين الفاتح والداكن. يُحفظ الاختيار في المتصفح، ويمكن مشاركة رابط إنجليزي بإضافة `?lang=en`. واجهة الزوار ولوحة الإدارة وإشعار الخصوصية يدعمون اللغتين؛ تعليقات الزوار تبقى بلغتها الأصلية.

ترجمات الكتالوج موجودة في `locales/catalog-en.json` وترجمات الواجهة في `locales/en.txt`. الأمر `node scripts/sync-locales.mjs` يولّد `admin/locale-en.js`؛ ينفّذ البناء والاختبارات والنشر هذا الأمر أيضًا. لتحديث ترجمة حديقة من لوحة الإدارة، افتح «تعديل الحدائق» ثم «إدارة المحتوى الإنجليزي». تُحفظ الحقول الإنجليزية منفصلة عن النص العربي، وتستخدم الواجهة ترجمة الكتالوج عند تركها فارغة. الموقع لا يرسل نصوص الزوار إلى خدمة ترجمة خارجية.

النسخة الكاملة: واجهة عربية للزوار على **Cloudflare Pages**، وواجهة API ولوحة إدارة على **Cloudflare Workers**، وقاعدة بيانات **D1**. GitHub هو مصدر الكود. لا توجد أسرار أو بيانات إنتاج في المستودع.

## الملفات

- `site/`: صفحة الزوار الكاملة وطبقة المشاركات؛ مصدر بناء Pages.
- `worker/`: API والمصادقة ومخطط قاعدة البيانات.
- `admin/`: لوحة الإدارة؛ تُنشر مع Worker فقط.
- `tests/`: تجربة محلية واختبارات؛ لا تُنشر.
- `source/base-index.html`: نسخة مرجعية من إصدار الموقع السابق لتتبع المصدر وإعادة توليد الدمج.
- `scripts/build.mjs`: بناء ملفات الزوار في `dist/` فقط.

## التشغيل المحلي

يتطلب Node.js 24 وChrome/Chromium.

```sh
npm ci
npm ci --prefix tests
npm run demo
```

الزوار: `http://127.0.0.1:8787/`، المشرف التجريبي: `http://127.0.0.1:8787/local-owner`.
الدخول وTurnstile محاكاة، وقاعدة البيانات مؤقتة. لا تنشر خادم التجربة ولا تدخل بيانات حقيقية فيه.

للاختبارات: اضبط متغير `CHROME` على مسار Chrome، ثم `npm test`.

## نشر Worker أولًا

1. انسخ `worker/wrangler.example.toml` إلى `worker/wrangler.toml` (مستبعد من Git).
2. سجّل الدخول: `npx wrangler login`.
3. أنشئ قاعدة مستقلة: `npx wrangler d1 create riyadhparks-community`، وضع معرّفها في الملف الفعلي. لا تعِد استخدام قاعدة الموقع السابق دون خطة ترحيل ونسخة احتياطية.
4. ضع عنوان Pages النهائي في `SITE_ORIGIN`، واسم نطاقه فقط في `TURNSTILE_HOST`.
5. أنشئ تطبيق Cloudflare Access للـWorker يحمي `/admin` و`/admin/*` و`/api/admin/*`، بسياسة تسمح ببريد المالك فقط. اضبط `ADMIN_EMAIL` و`ACCESS_TEAM` و`ACCESS_AUD`. تحقق من حماية نطاق workers.dev وأي نطاق مخصص مستخدم.
6. اترك `SUBMISSIONS_ENABLED = "false"` و`COMMUNITY_MODE = "complete"` أثناء تجهيز الخدمات.
7. نفّذ المخطط مرة واحدة على القاعدة الجديدة:

```sh
npx wrangler d1 execute riyadhparks-community --remote --file worker/schema.sql --config worker/wrangler.toml
npm run worker:deploy
```

لا تنشر `tests/local-project.mjs`. ملف `worker/worker.js` هو نقطة دخول الإنتاج ويستخدم التحقق الحقيقي.

## ربط Cloudflare Pages بـGitHub

أنشئ مشروع Pages باستخدام Git integration واختر هذا المستودع والفرع المطلوب. إعدادات البناء:

| الإعداد | القيمة |
|---|---|
| Framework preset | None |
| Root directory | جذر المستودع |
| Build command | `npm run build` |
| Build output directory | `dist` |
| `NODE_VERSION` | `24` |
| `RP_API_BASE` | عنوان Worker عبر HTTPS، دون `/` في النهاية |
| `RP_SUBMISSIONS_ENABLED` | `false` مبدئيًا |

البناء يفشل عند غياب عنوان API. لا تضع مفاتيح سرية في متغيرات تبدأ بـ`RP_`؛ قيمها تظهر في المتصفح. متغيرات الإنتاج والمعاينة مستقلة؛ استخدم Worker وقاعدة مستقلين للمعاينة، أو عطّل المشاركات فيها. السماح بـCORS في Worker مضبوط على أصل واحد محدد، وليس جميع نطاقات المعاينة.

## تفعيل مشاركات الزوار

بعد اختبار الواجهة ولوحة الإدارة:

1. جهّز وانشر إشعار خصوصية نهائيًا على عنوان HTTPS ينتهي بـ`.html`؛ لا يتضمن المشروع نصًا معتمدًا أو صفحة وهمية للإنتاج.
2. أنشئ Turnstile لنطاق الزوار النهائي.
3. خزّن `TURNSTILE_SECRET` و`RATE_KEY` (قيمة عشوائية قوية) باستخدام `npx wrangler secret put NAME --config worker/wrangler.toml`.
4. ضع `PRIVACY_NOTICE_URL` في إعداد Worker ثم فعّل `SUBMISSIONS_ENABLED` وانشره.
5. في Pages اضبط `RP_SUBMISSIONS_ENABLED=true` و`RP_SITE_KEY` و`RP_PRIVACY_URL` بنفس عنوان الإشعار، وأعد البناء.
6. جرّب إرسالًا حقيقيًا، وأنه لا يظهر قبل الموافقة، ثم الموافقة والرفض، ودخول المشرف والخروج ورفض غير المالك. تحقق من النسخ الاحتياطي والاستعادة قبل التشغيل العام.

لتعطيل الاستقبال: أعد `SUBMISSIONS_ENABLED` إلى `false` في Worker وانشره؛ عطّل أيضًا متغير Pages وأعد البناء لإخفاء الإرسال من الواجهة.

## التحقق والنشر

GitHub Actions يفحص API وD1 والمصادقة والمتصفح وحزمة Worker وبناء الواجهة. لا ينشر Worker ولا يطبّق مخططًا على الإنتاج تلقائيًا. Pages ينشر الواجهة عند ربط GitHub وتحديث فرع الإنتاج.

الخريطة وبعض موارد الواجهة تعتمد على خدمات خارجية، منها Leaflet وTailwind وخرائط ArcGIS وOverpass؛ اختبارات المتصفح المحلية تحجب طلبات الخرائط وليست اختبارًا لتوافر تلك الخدمات. بيانات الحدائق مضمّنة ويجب مراجعة دقتها وحقوق المصادر عند الإطلاق.

مراجع الإعداد: [Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) و[Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/).
