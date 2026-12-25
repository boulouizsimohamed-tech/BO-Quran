# القرآن الكريم (BO Quran)

> **"صَدَقَةٌ جَارِيَةٌ لأَبِي وَأُمِّي"**
>
> اللهم احفظ والديّ وأطل في عمرهما على طاعتك، ومتّعهما بالصحة والعافية، واجعل هذا العمل خالصاً لوجهك الكريم وفي ميزان حسناتهما، ونفع به كل من قرأه أو استمع إليه.

<p align="center">
  <img alt="React Native" src="https://img.shields.io/badge/React%20Native-0.88-61DAFB?style=for-the-badge&logo=react&logoColor=white" />
  <img alt="Expo" src="https://img.shields.io/badge/Expo-SDK%2058-000020?style=for-the-badge&logo=expo&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
  <img alt="Open Source" src="https://img.shields.io/badge/Open%20Source-MIT-0F766E?style=for-the-badge&logo=open-source-initiative&logoColor=white" />
</p>

تطبيق جوال هادئ لقراءة القرآن الكريم والاستماع إليه، مبني بـ **React Native + Expo (SDK 58) + TypeScript**، بواجهة عربية RTL بالكامل، ونص مصحف عثماني يعمل دون اتصال، وتلاوات مباشرة من `mp3quran.net`.

---

## المزايا

- **قراءة القرآن دون اتصال (Offline Quran Reading)**
  - نص القرآن الكريم كاملاً (١١٤ سورة، ٦٢٣٦ آية) بالرسم العثماني مضمّن داخل التطبيق بخط **Amiri Quran**.
  - بسملة مزخرفة في بداية كل سورة ما عدا سورة التوبة، وفواصل آيات ﴿١﴾ ﴿٢﴾ مع تظليل الآية عند لمسها.
  - تحكم بحجم خط المصحف (أ− / أ+) وإخفاء تلقائي لرأس الشاشة عند التمرير.

- **استماع مباشر عبر MP3Quran API (Online Audio via MP3Quran API)**
  - قائمة القرّاء تُجلب من `https://www.mp3quran.net/api/v3/reciters?language=ar` مع بحث وحفظ محلي وقائمة احتياطية تعمل دون اتصال.
  - تشغيل السور بروابط `server + 001.mp3` مع مشغّل مصغّر عائم، مشغّل كامل الشاشة، شريط تمرير، وانتقال تلقائي للسورة التالية.

- **الوضع النهاري والليلي (Dark / Light Mode)**
  - لوحة نهارية دافئة (بيج `#FAF8F5`) ولوحة ليلية هادئة (كحلي `#0F172A`) بلمسات زمردية وذهبية.
  - انتقال سلس بين الوضعين بتدرّج ألوان عبر Reanimated، وحفظ الاختيار محلياً.

- **حفظ آخر قراءة (Last Read Bookmark)**
  - تتبّع تلقائي لآخر آية ظاهرة وحفظها مع السورة، وبطاقة «متابعة القراءة» في الرئيسية للعودة فوراً من حيث توقفت.

- **مزايا إضافية**
  - بحث فوري في السور بالاسم أو الرقم، وفهرس متحرك للسور الـ ١١٤.
  - شاشة إعدادات تضمّ المظهر وحجم الخط وبطاقة «عن التطبيق» مع الإهداء.
  - مؤثرات لمسية خفيفة وحركات سلسة بـ `react-native-reanimated`.

---

## التقنيات

| التقنية | الاستخدام |
| --- | --- |
| React Native 0.88 | واجهة الجوال |
| Expo SDK 58 | البناء، الخطوط، الصوت، شاشة البداية |
| TypeScript 6 | أنواع صارمة لكل البيانات والخدمات |
| expo-audio | بثّ التلاوات الصوتية |
| react-native-reanimated | الانتقالات والحركات |
| react-native-gesture-handler | الشريط السفلي لاختيار القارئ وشريط التقدّم |
| AsyncStorage | حفظ الإعدادات وآخر قراءة |

---

## تشغيل المشروع

يتطلب **Node.js 20+** وتطبيق **Expo Go** أو محاكي Android/iOS.

```bash
npm install

# بدء خادم التطوير
npm start

# التشغيل المباشر
npm run android
npm run ios
npm run web

# فحص الأنواع
npm run typecheck
```

### بناء ملف APK للتجربة عبر EAS Build

المشروع مهيأ عبر `eas.json` بملف تعريف `preview` يُنتج ملف **APK** قابلاً للتثبيت مباشرة على هاتف Android (أما `production` فيُنتج `AAB` للنشر على Google Play).

```bash
# 1) تسجيل الدخول بحساب Expo (مرة واحدة)
npx eas-cli@latest login

# 2) ربط المشروع بحساب EAS (مرة واحدة) — يضيف projectId إلى app.json
npx eas-cli@latest init

# 3) بناء APK للتجربة
npx eas-cli@latest build --platform android --profile preview
```

- عند أول بناء يسأل EAS عن توليد **Android Keystore**؛ اختر **Yes** ليُنشئه ويحفظه نيابةً عنك. لا تُضف أي مفاتيح توقيع إلى المستودع.
- يستخدم المشروع إضافة `expo-build-properties` لتعطيل تصغير الشيفرة (R8) وضغط الموارد في نسخ release، لتفادي فشل `minifyReleaseWithR8` أثناء البناء.
- بعد انتهاء البناء يظهر رابط تنزيل APK (ويمكن عرضه لاحقاً بالأمر `npx eas-cli@latest build:list`). افتح الرابط من الهاتف أو امسح رمز QR لتثبيت التطبيق، مع السماح بتثبيت التطبيقات من مصادر غير معروفة إن طلب Android ذلك.
- لبناء نسخة الإنتاج (AAB): `npx eas-cli@latest build --platform android --profile production`.

> **ملاحظة مهمة**: يجب إعادة بناء APK بعد أي تحديث يغيّر المكتبات الأصلية (مثل الانتقال من `expo-av` إلى `expo-audio`). التحديث الهوائي (OTA) لا يستطيع استبدال المكتبات الأصلية المضمّنة في APK قديم.

> الخطوط العربية (Cairo و Amiri Quran) وملفات البيانات مضمّنة محلياً، لذا يعمل التطبيق دون اتصال بالكامل باستثناء جلب قائمة القرّاء وبثّ الصوت.

### إعادة توليد البيانات المضمّنة (اختياري)

```bash
npm run build:data
```

يُعيد هذا الأمر توليد:

| الملف | المصدر | المحتوى |
| --- | --- | --- |
| `assets/quran.json` | `https://api.quran.com/api/v4` | 114 سورة، 6236 آية بالرسم العثماني + بيانات السورة |
| `assets/fallback-reciters.json` | `https://www.mp3quran.net/api/v3` | 14 قارئاً احتياطياً مع روابط الخوادم |

---

## بنية المشروع

```text
.
├── App.tsx                     # نقطة الدخول: الخطوط، شاشة البداية، مزوّدات السياق، حدود الأخطاء
├── index.ts                    # تسجيل التطبيق + react-native-gesture-handler
├── app.json                    # إعدادات Expo (الأيقونة، شاشة البداية، الصوت في الخلفية)
├── eas.json                    # ملفات تعريف EAS Build (preview: APK، production: AAB)
├── assets/
│   ├── icon.png                # شعار التطبيق (أيقونة + شاشة بداية)
│   ├── quran.json              # نص القرآن الكريم (دون اتصال)
│   └── fallback-reciters.json  # قائمة القرّاء الاحتياطية
├── scripts/
│   └── build-data.mjs          # توليد ملفات البيانات من المصادر الخارجية
└── src/
    ├── components/             # مكوّنات الواجهة (بطاقات، مشغّلات، أوراق سفلية، زخارف، شاشة خطأ الجذر)
    ├── context/
    │   ├── AudioContext.tsx    # حالة التشغيل، التقدّم، التبديل التلقائي، تغيير القارئ
    │   ├── QuranContext.tsx    # تحميل النص والتحقق من صحته
    │   └── SettingsContext.tsx # حجم الخط، آخر قراءة، القارئ المختار، الوضع
    ├── navigation/
    │   └── AppNavigator.tsx    # تنقّل خفيف بين الرئيسية والقراءة والإعدادات
    ├── screens/
    │   ├── HomeScreen.tsx      # فهرس السور والبحث
    │   ├── ReadingScreen.tsx   # قراءة السورة والتحكم بالخط والتتبّع
    │   └── SettingsScreen.tsx  # المظهر، حجم الخط، وبطاقة عن التطبيق والمطوّر
    ├── services/
    │   ├── audioService.ts     # إنشاء مشغّل expo-audio وتشغيل التلاوات والتحكم بها
    │   ├── mp3QuranApi.ts      # جلب القرّاء واختيار أفضل رواية (حفص مرتل)
    │   ├── quranService.ts     # قراءة نص القرآن والتحقق من بنيته
    │   └── storageService.ts   # AsyncStorage مع تحقق من الأنواع
    ├── theme/                  # الألوان، الخطوط، المسافات، ThemeProvider
    ├── types/                  # الأنواع المشتركة (quran, audio, theme, navigation)
    └── utils/                  # تنسيق الأرقام العربية، المؤثرات الاهتزازية، إخفاء شاشة البداية الآمن
```

---

## ملاحظات تقنية

- **الاتجاه RTL**: لا يُستخدم `I18nManager.forceRTL`؛ بل أنماط صريحة (`row-reverse`، `textAlign: 'right'`، `writingDirection: 'rtl'`) لضمان سلوك متسق على كل المنصات.
- **الهوية**: اسم التطبيق **BO Quran**، وأيقونته وشاشة بدايته تستخدمان الشعار `assets/icon.png` على خلفية زمردية داكنة `#063D38`.
- **الصوت**: يستخدم المشروع `expo-audio` (`~58.0.12`) المتوافق مع React Native 0.88 وExpo SDK 58، مع تهيئة واجهة الصوت للقراءة في الوضع الصامت والتشغيل في الخلفية، ومن دون طلب إذن الميكروفون لأنه غير مستخدم.
- **الاستقرار عند بدء التشغيل**: تُخفى شاشة البداية دائماً بعد جهوزية الخطوط والإعدادات (مع مؤقّت احتياطي)، وتُستبدل الخطوط بخطوط النظام عند فشل تحميلها، ويُغلّف جذر التطبيق بـ `AppErrorBoundary` يعرض الخطأ وإعادة المحاولة بدلاً من الإغلاق الصامت. ملاحظة: أخطاء المكتبات الأصلية قبل تشغيل JavaScript (مثل تعارض مكتبة أصلية) لا تستطيع أي حدود أخطاء JS التقاطها.
- **Babel و Reanimated**: لا يوجد ملف `babel.config.js` مخصّص؛ إذ يضيف `babel-preset-expo` في SDK 58 إضافة `react-native-worklets/plugin` (التي تعيد `react-native-reanimated/plugin` تصديرها) تلقائياً في آخر قائمة الإضافات. إضافة الإضافة يدوياً قد تكرّر التحويل.
- **الخصوصية والأمان**: لا توجد مفاتيح API أو أسرار أو حسابات داخل الشيفرة؛ كل البيانات المجلوبة من واجهات عامة، ولا يُخزَّن أي شيء خارج جهاز المستخدم.
- **التخزين المحلي**: إعدادات المستخدم (الوضع، حجم الخط، القارئ، آخر قراءة) تُحفظ في `AsyncStorage` وتُستعاد قبل عرض الواجهة لتجنّب أي وميض.

---

## المصادر

- نص القرآن الكريم: [Quran.com API v4](https://api.quran.com/api/v4) (رسم عثماني، ترقيم كوفي).
- التلاوات الصوتية وقائمة القرّاء: [mp3quran.net](https://www.mp3quran.net) — API v3.
- الخطوط: [Amiri Quran](https://fonts.google.com/specimen/Amiri+Quran) و [Cairo](https://fonts.google.com/specimen/Cairo) عبر `@expo-google-fonts`.

---

## المطوّر

**Mohamed Boulouiz (محمد بولويز)**

- GitHub: [https://github.com/boulouizsimohamed-tech](https://github.com/boulouizsimohamed-tech)

---

## دعاء

اللهم اجعل هذا العمل صدقةً جاريةً لأبي وأمي، واغفر لهما وارحمهما كما ربياني صغيراً. نسألكم — أعزاءنا الزوّار — أن تدعوا لوالديّ بالصحة والعافية وطول العمر على طاعتك، وأن تجعلوا لكم نصيباً من الدعاء بظهر الغيب؛ فالدعاء هو أجمل ما يُهدى للوالدين.

> اللهم احفظ والديّ وأطل في عمرهما على طاعتك، ومتّعهما بالصحة والعافية، واجعل هذا العمل خالصاً لوجهك الكريم وفي ميزان حسناتهما، ونفع به كل من قرأه أو استمع إليه.

---

## الترخيص

MIT — انظر ملف [LICENSE](./LICENSE).
