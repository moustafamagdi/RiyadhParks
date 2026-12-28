# RiyadhParks — دليل حدائق الرياض

الموقع: https://riyadhparks.com/ · لوحة المالك: https://admin.riyadhparks.com/admin · [إشعار الخصوصية والتواصل](https://riyadhparks.com/privacy.html).

واجهة الزوار الأساسية على `riyadhparks.com`؛ نسخة `www` وواجهة Pages القديمة تحوّلان الزائر بتحويل HTTP 301 مع الحفاظ على المسار والاستعلام. قائمة Cloudflare Bulk Redirects باسم `riyadhparks_canonical` وقاعدة الحساب بنفس الاسم تديران التحويل، دون شمول subdomains أخرى. لوحة الإدارة على `admin.riyadhparks.com` خلف Cloudflare Access بنفس سياسة بريد المالك، والـAPI العام يظل على عنوان Worker. إعدادات DNS وPages وTurnstile تُدار على حساب Cloudflare.

## بدء محادثة تطوير جديدة

ابدأ من الفرع الرئيسي `main` في هذا المستودع، واقرأ [ملف تسليم المشروع](docs/PROJECT-HANDOFF.md) لمعرفة حالة الإنتاج، التشغيل المحلي، وخطوات التحديث الآمن.

## الظهور في محركات البحث

البناء يولّد دليلًا قابلًا للزحف في `/parks/` و`/en/parks/` وصفحة HTML مستقلة لكل حديقة في اللغتين؛ المحتوى ظاهر دون JavaScript. الصفحات تتضمن canonical وhreflang متبادلة وبيانات Schema.org Park دون تقييمات أو مواعيد منظمة غير مؤكدة. روابط التفاصيل في الخريطة تشير للصفحات المنشورة فقط؛ رابط الرجوع للخريطة يستخدم `?park=ID&lang=ar|en` لفتح الدبوس المطلوب. المظهر محفوظ بين الخريطة والصفحات.

`/sitemap.xml` يحتوي الرئيسية والدليل وصفحات الحدائق. `/robots.txt` يشير إليه، و`404.html` يعيد أخطاء المسارات غير الموجودة بدل صفحة الخريطة كـsoft 404. يُرسل رابط sitemap من Google Search Console الخاص بالدومين `riyadhparks.com`؛ الفهرسة والترتيب غير مضمونين.

في بيئة Pages الإنتاجية، `RP_SEO_OVERLAY=true` يجعل البناء يقرأ `/api/public/overlay` ويضم التعديلات المعتمدة والحدائق المضافة. فشل جلب البيانات يمنع نشر نسخة قديمة. صفحات البحث لقطة عند كل نشر؛ بعد تغييرات المحتوى في الإدارة، أعد محاولة آخر نشر من Pages لتحديثها. الخريطة نفسها تستمر في قراءة أحدث البيانات مباشرة. البناء المحلي وCI يستخدمان الكتالوج الأساسي دون الشبكة ما لم تُفعّل المتغير صراحة. لا يُكتب أي محتوى اختبار إلى الإنتاج.

## إحصائيات الاستخدام

Cloudflare Web Analytics مرتبط بمشروع Pages، ويضيف Pages كود القياس عند النشر. تُقرأ الزيارات ومشاهدات الصفحات والأجهزة والمصادر والأداء من لوحة Cloudflare Web Analytics.

لتفاصيل التفاعل افتح لوحة الإدارة ثم «إحصائيات الاستخدام» (`/admin?tab=analytics`). التقرير يعرض فتح تفاصيل الحدائق وضغطات روابط الاتجاهات، وأعلى 10 حدائق لكل نوع، والتوزيع اليومي لفترات 7 أو 30 أو 90 يومًا بتوقيت الرياض. عرض بطاقة حديقة في القائمة وحده لا يُعد فتحًا. هذه أفعال وليست أشخاصًا فريدين أو زيارات فعلية للحديقة.

يُرسل المتصفح نوع الفعل ومعرّف الحديقة فقط إلى `/api/analytics/events`، وتُحفظ عدادات مجمعة حسب اليوم دون سجل زوار أو إحداثيات أجهزة. تُدمج الأفعال المتكررة لنفس الحديقة والنوع خلال 30 ثانية في الصفحة المفتوحة؛ لا يجري التتبع عند إرسال DNT/GPC. تحديد المعدل يستخدم قيمة IP مشتقة مؤقتة منفصلة عن حصة المشاركات. العدادات مؤشرات تقريبية وقد تنقص بسبب أدوات الخصوصية أو الشبكة أو تحديد المعدل؛ ليست مناسبة للفوترة أو عدّ الأشخاص.

عند ترقية قاعدة موجودة، طبّق `worker/migrations/0001_analytics.sql` قبل نشر Worker؛ المخطط الكامل `worker/schema.sql` مناسب لقاعدة جديدة. مهمة التنظيف تحتفظ بآخر 90 يومًا من عدادات التفاعل. إعدادات Web Analytics نفسها تُدار من Cloudflare.

## اللغة والمظهر

بناء واجهة الزوار يولّد CSS باستخدام Tailwind 3.4.17 وينتقي الأيقونات المستخدمة فقط، ويخدم Leaflet محليًا. ملفات CSS والأيقونات وكود الخريطة تحمل بصمة محتواها وتُخزّن سنة في المتصفح، مع تحميل JavaScript عبر `defer`. نصوص Google القديمة في `liveReviews` لا تستخدمها الواجهة وتُحذف من حزمة النشر فقط؛ تبقى الأرقام والبيانات الأصلية في المصدر، وتقييمات زوار الدليل من API. الخريطة المخفية على الموبايل تؤجل الصور والعلامات إلى ظهورها. الإثراء الاختياري من Overpass يبدأ عند تحريك الخريطة أو تكبيرها أو استخدام لوحة المفاتيح عليها، بدل الاعتماد على الخدمة الخارجية عند فتح الدليل. عناوين الحدائق H2 بعد عنوان الصفحة H1، وروابط التفاصيل والاتجاهات تحمل اسم الحديقة لقارئ الشاشة، وألوان التقييمات تحقق تباين النص الصغير. الترجمة تستخدم بحثًا واحدًا مؤجلًا وذاكرة مؤقتة، ولا تعيد توليد SVG الموجودة.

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

## إعداد Worker لبيئة جديدة فقط

لو بتحدّث النسخة الموجودة، اتبع [ضوابط تحديث الإنتاج](docs/PROJECT-HANDOFF.md#production-release-safeguards) بدل خطوات الإنشاء التالية.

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


## التطبيق والحسابات الاختيارية

الواجهة PWA قابلة للتثبيت من المتصفح، دون متجر تطبيقات. المفضلة محلية لهذا المتصفح (حتى 200 حديقة). Service Worker يخزن ملفات العرض العامة والدليل و20 صفحة مزارة فقط؛ لا يخزن API أو الحسابات أو الخرائط الخارجية. الصفحة المحفوظة قد تكون أقدم من البيانات الحالية. التحديث ينتظر ضغط الزائر على «تحديث متاح» وموافقته على إعادة التحميل.

الحسابات اختيارية عبر Google فقط، دون بريد أو كلمة سر خاصة بالموقع. بيانات الحساب والإنجازات خاصة، باستثناء بيانات المتصدرين التي تختار نشرها. المساهمات السابقة المجهولة لا تُربط تلقائيًا. حذف الحساب يمحو بياناته الخاصة، وتبقى المساهمات المنشورة مجهولة دون ربط بالحساب. استعادة الدخول تتم من خلال حساب Google.

النقاط بعد الاعتماد: إضافة حديقة 30، تصحيح 15، تقييم مكتوب من 20 حرفًا 5 بصرف النظر عن عدد النجوم. النجوم وحدها لا تمنح نقاطًا. مرة واحدة لكل نوع وحديقة وحساب، والإضافات المتقاربة ضمن شبكة إحداثيات تقارب 100 متر لا تتكرر لنفس الحساب. حد أقصى 60 نقطة يوميًا بتوقيت الرياض. سحب النقاط لا يعيد فرصة التكرار. المستويات عند 50 و150 نقطة، وشارات للمساهمة الأولى و5 تصحيحات و3 حدائق و5 تقييمات. الظهور في لوحة المتصدرين اختياري؛ لا توجد مكافآت مالية.

لتفعيل الحسابات في نشر جديد:

1. طبّق `worker/migrations/0002_members.sql` على D1 الموجود (إضافة جداول دون حذف بيانات).
2. ثبّت نطاق الزوار النهائي في `SITE_ORIGIN`؛ فعّل `MEMBERS_ENABLED="true"` وانشر Worker.
3. أضف في إعدادات إنتاج Pages ربط خدمة `COMMUNITY_API` بالـWorker `riyadhparks-community`، واضبط `RP_MEMBERS_ENABLED=true` ثم أعد النشر. دالة Pages `/api/member/*` فقط تمرّر الطلبات إلى الخدمة؛ باقي الصفحات ملفات CDN. `_routes.json` يمنع تشغيل الدالة على الملفات العامة.
4. راجع إشعار الخصوصية المنشور واختبر الدخول باستخدام Google من جهازك. اختبارات `members.mjs` و`app.mjs` تستخدم قاعدة محلية وخدمة Google تجريبية للتحقق من الدخول والمفضلة والعمل دون إنترنت.


## Google Sign-In

الربط يستخدم زر Google Identity Services الرسمي (popup callback)، ولا يحتاج Client Secret أو صلاحية Gmail/Drive. تُحمّل مكتبة Google عند فتح نافذة الدخول لعرض الزر الرسمي مباشرة، ولا يوجد One Tap أو دخول تلقائي. نتحقق عبر `jose` من توقيع RS256 بمفاتيح Google العامة، والمُصدر والجمهور والعمر والانتهاء وnonce عشوائي يستخدم مرة واحدة ومرتبط بملف ارتباط HttpOnly. لا تُخزن رموز Google أو البريد أو الاسم أو الصورة؛ المفتاح الوحيد للربط هو `sub`.

الإعداد:

1. في Google Auth Platform أنشئ تطبيق External باسم Riyadh Parks Guide، وحدد الصفحة الرئيسية `https://riyadhparks.com/` والخصوصية `https://riyadhparks.com/privacy` والنطاق `riyadhparks.com`. راجع بنفسك سياسة Google قبل الموافقة عليها.
2. أنشئ OAuth Client من نوع Web application بعنوان Authorized JavaScript origin `https://riyadhparks.com`؛ الـpopup لا يحتاج Redirect URI. لا تشارك Client Secret ولا تضفه للمشروع. انشر الجمهور In production ليعمل لجميع الزوار، مع الالتزام بأي تحقق تطلبه Google.
3. طبّق `worker/migrations/0003_google.sql` على D1، ثم ضع Client ID العام في `GOOGLE_CLIENT_ID` وفعّل `GOOGLE_ENABLED="true"` في إعداد Worker وانشره. واجهة `/api/member/me` تتحكم بظهور الزر، دون إعداد Pages إضافي.
4. الحساب الجديد يبدأ باسم Explorer ويدخل مباشرة بالاعتماد على Google، دون كود استعادة أو خطوات مفتاح مرور. الاستعادة بالكود تزيل ربط Google القديم لحماية الحساب.

`tests/google.mjs` يختبر توقيعات RSA فعلية وحماية الأصل وإعادة استخدام الرمز وعدم دمج الحسابات والحفاظ على النقاط وحذف الربط. الحسابات الحقيقية تُختبر بعد تفعيل بيانات Google؛ الاختبارات المحلية لا تطلب صلاحية حساب Google حقيقي.

تسجيل الدخول عبر Google فقط، ويظهر الزر الرسمي مباشرة داخل إنجازاتي. لا توجد طرق دخول أو استعادة إضافية.


## لوحة المتصدرين

من زر المتصدرون يمكن لأي زائر مشاهدة أعلى 20 مشاركًا اختاروا الظهور، للشهر الحالي أو لكل الوقت بتوقيت الرياض. النقاط من سجل المكافآت النشطة فقط؛ سحب الموافقة أو حذف التقييم يخفض ترتيب صاحبه. النقاط المتساوية تعطي نفس المركز. لا يظهر أصحاب صفر نقاط أو الحسابات الخاصة، ولا تُعرض معرّفات الحساب أو Google أو المشاركات المعلقة.

الانضمام من إنجازاتي عبر اسم مستعار وموافقة صريحة غير محددة مسبقًا. الاسم العام فريد دون تمييز حالة الحروف اللاتينية. إلغاء الظهور يحفظ النقاط ويخفي الحساب فورًا. طبّق `worker/migrations/0005_leaderboard.sql` على قاعدة موجودة قبل نشر Worker؛ الحسابات الحالية تظل خاصة افتراضيًا. مخطط `worker/schema.sql` يتضمن الحقل والفهرس للنشر الجديد. الاختبار `tests/leaderboard.mjs` يفحص الموافقة وحد الشهر والتعادل والخصوصية والتراجع وحد النتائج.


## أسئلة زيارة الحدائق

زر «زرت الحديقة؟ شارك معلوماتك» متاح في بطاقات الحدائق المعروفة وصفحات التفاصيل والخريطة. يتطلب حساب Google، ويعرض أسئلة عن أرضية الألعاب (رمل/ترتان)، وجود دورات مياه، والسور، ومنطقة ألعاب الأطفال، وممشى، ومواقف سيارات للحديقة. الأسئلة الستة اختيارية، ويمكن إرسال إجابة واحدة فقط. كل إجابة تُحفظ كمقترح تصحيح منفصل للمراجعة، دون تغيير البيانات تلقائيًا. المشرف يرى آخر إجابة لكل حساب وسؤال ضمن 90 يومًا، مع الاختلافات والمعلومة الحالية، ويوافق أو يرفض من قائمة المراجعة. عند اعتماد إجابة أحدث، لا يمكن اعتماد إجابة أقدم للسؤال نفسه في الحديقة نفسها، لكن يمكن رفضها. اعتماد إجابات المرافق يُبنى على أحدث قائمة مرافق حتى لا يكتب فوق تعديلات أحدث؛ التراجع يسحب المكافأة.

مرة واحدة لكل حساب عن كل سؤال لكل حديقة في اليوم، ويبدأ يوم جديد عند منتصف الليل بتوقيت الرياض، وحتى 30 إجابة للحساب خلال 24 ساعة و10 مجموعات إرسال لكل ساعة للقيمة المشتقة من IP، وسقف قائمة المراجعة 100 مشاركة. 5 نقاط للسؤال والحديقة مرة واحدة طوال عمر الحساب، ضمن سقف 60 يوميًا؛ إعادة التأكيد في يوم آخر لا تكرر المكافأة. تستخدم الإجابات الجديدة تاريخ يوم الرياض (YYYY-MM-DD)، وتظل الإجابات القديمة ذات مفتاح الشهر محفوظة؛ ما أُرسل منها في اليوم نفسه يُحتسب ضمن حد ذلك اليوم. لا يلزم ترحيل إضافي لتغيير الحد اليومي. يتم توليد `worker/visit-base.js` من `admin/parks-base.json` عبر `scripts/sync-locales.mjs` قبل البناء والفحص والنشر.

الدعوة القريبة اختيارية داخل الصفحة فقط بعد طلب GPS: أقرب حديقة مطابقة خلال 300 متر ودقة لا تتجاوز 100 متر. اختيار حي أو دبوس يدوي لا يفعّلها. لا تتبع خلفية أو ادعاء بإثبات الزيارة، ولا تصل الإحداثيات إلى API الأسئلة. لا إرسال تلقائي أو قائمة إرسال دون إنترنت. طبّق ترحيلات D1 المعلّقة بالترتيب، بما فيها `worker/migrations/0010_expand_visit_questions.sql`، قبل نشر Worker. تعرض Pages الأسئلة الثلاثة القديمة إذا لم يعلن Worker عن الأسئلة الإضافية. `tests/visits.mjs` و`tests/visits-ui.mjs` يفحصان API وD1 والموافقة والنقاط والترجمات وسلوك الدعوة بقيم موقع تجريبية.

### Referral sharing
The bilingual Share dialog offers the native share sheet, WhatsApp and copy link. Signed-in accounts get a reusable random 12-character referral code (`/?r=…`). An eligible opening earns 2 points; opening the share dialog or copying does not. Browser-cookie deduplication (30-day cookie) and a daily rotating network hash limit repeats, and own signed-in visits are excluded. This is best-effort browser attribution, not verified visitor identity. Referral points share the 60-point Riyadh daily cap with moderation rewards, appear separately in achievements, and count toward leaderboard points without increasing approved contribution counts. Account deletion cascades referral data. Apply `worker/migrations/0007_share_referrals.sql` before deploying the Worker.

### Friends and group outings
Apply `worker/migrations/0008_social_outings.sql` before Worker deployment. Google members create single-use private friendship links (7 days). Mutual friends can receive outing invitations requiring separate acceptance. Up to 8 people can join; each supplies their own private approximate starting point, required features and preferred features. Matching uses the current approved catalogue, filters all required features, and minimizes the furthest straight-line distance, then total distance; preferred features break ties. The top 3 support voting and organizer confirmation. No-match alternatives show unmet requirements and cannot be voted/finalized. Locations are returned only to their owner; participant nicknames, readiness, votes and approximate park distances are shared within accepted outings. Changes reset votes and the final choice. Rev-guarded D1 batches serialize mutations. Leaving erases membership data, removing friends cancels pending invitations, and account deletion cascades private data and resets affected outings. Hourly cleanup deletes outings after 30 days without a change and expired friendship invitations. No friendship/vote rewards.
PWA install is hidden in standalone mode or after an observed install (persisted locally). A waiting update overrides this with an amber Update available button. Share dialog uses a full-width native action and equal WhatsApp/copy actions.

### In-app social notifications and live replies
Apply `worker/migrations/0009_social_notifications.sql` before deployment. Notifications are written in the same transaction as trip invitation/acceptance, vote, preference and final-choice mutations. Duplicate votes and unchanged preference saves do not generate repeat notifications. Link previews save an actionable friend request for the invitee; members may also send direct requests by pasting a friend’s invitation link/code. Approval remains explicit; rejected requests are deduplicated until the invitation expires. Inboxes/read operations are recipient-scoped, private and uncached. Notifications expire after 30 days and cascade with related outings/requests/accounts.
The visitor polls a small revision/unread feed every 12 seconds while visible and online, backing off after failures and suspending hidden-tab network polling. Only changed trip results/participant lists and hub lists are patched, preserving unsent names, requirements and map locations. Notifications support unread badges, approval/open actions and marking the displayed items as read. Native share, WhatsApp and clipboard include contextual bilingual explanations for the public guide, friendship invitation and private outing links; outing links never bypass membership checks.

### Outing address search and Muayzilah district
Al Muayzilah is now stored/displayed as `حي المعيزلية` with its English district value retained, including the district filter and approximate starting-point preset. Visitor search normalizes Arabic letter variants/diacritics.
Authenticated outing participants may explicitly search an address/street/landmark. Results are restricted to the Riyadh bounding box and Saudi Arabia, shown with OpenStreetMap/Photon attribution, and preview a movable pin without saving automatically. No keystroke search, raw-query cache, database query text or search-history persistence. The proxy uses Photon’s public demo for **very occasional** searches, with 10 requests/hour per network, an application-wide one-request-per-second bucket and 100 external searches/day. It is a best-effort free service; use a managed/self-hosted Photon instance if traffic grows. `PHOTON_ORIGIN` can switch to an administrator-controlled HTTPS origin without a client update. See https://github.com/komoot/photon#demo-server and its API documentation. Known Muayzilah spellings resolve locally to an approximate district point to avoid fuzzy matches with different neighborhoods. Results are size-bounded, time-limited, deduplicated, and filtered server-side; no extra migrations, keys or paid services are required.

### Opening-hours evidence

The raw legacy `hours24` and `hoursText` are retained for audit and moderation, but neither unknown hours nor a single-day listing qualifies for the public 24-hour filter or outings requirement. The common `RPFacilityFacts` rule requires an explicit all-week schedule (prefer the canonical `24/7` string), a public source, and a valid non-future verification date entered by an administrator. Keep ordinary schedules separate from seasonal events; don't enter personal data in the public source field. Updating the claimed schedule without fresh source and date invalidates earlier evidence. A visitor correction alone is not verified evidence. If no park has evidence, the filter honestly returns no results. Partial schedules are displayed as partial, not a whole-week claim. No D1 schema migration is required. Run `node tests/hours.mjs` as well as the usual validation suite before publishing; test the Worker and Pages together.
