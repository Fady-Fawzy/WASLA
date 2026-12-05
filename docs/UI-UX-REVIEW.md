# مراجعة UI/UX — صفحة الأدمن وبوابة العميل

التاريخ: 5 ديسمبر 2026.
المرجع في أشكال وألوان الكروت هو صفحة الأدمن.

**طريقة المراجعة:**
- تشغيل النسخة التجريبية (`frontend-demo`) ومراجعة كل صفحة على ديسكتوب 1440، وموبايل 375، وفي الوضع الداكن.
- مراجعة كود كاملة للبوابتين. أهم النقط اتراجعت في الكود سطر بسطر.

الملفات تحت `frontend/src/`. النقط مرتبة حسب الأولوية.

---

## مرجع تصميم الأدمن

| العنصر | القيمة في الأدمن | المكان |
|---|---|---|
| Panel | خلفية `--surface`، حدود `1px --line`، radius **12px**، `--shadow-panel`. الهيدر padding `17px 21px`، و h2 حجمه 20px | `pages/admin/admin.css:380-400` |
| كارت KPI | كروت **منفصلة** في grid بمسافة 12px. radius 10، padding `15px 17px`، رقم 30px، أيقونة 33px على `--sand`، سهم. في الـ hover: حد بلون الـ accent وخط نحاسي فوق | `admin.css:588-624`، `revivalMotion.css:770-792` |
| Badge | padding `3px 9px`، radius 6، خط 11px/600. الألوان: أخضر / كهرماني / أحمر / رمادي حسب الحالة | `admin.css:502-538`، `components/DashboardUI.jsx:130-157` |
| الجداول | خط 12px، أول وآخر خلية padding 21px، `th` uppercase بحجم 11px | `admin.css:625-773` |
| الأزرار | primary: min-height 39، radius 8. icon: 38×38 radius 7 | `admin.css:309-373` |
| التوكنز | `styles/dashboardTokens.css`، فيه radius xs/sm/md/lg = 6/8/10/14 | |

---

## 🔴 أولوية عالية

### الاتنين (مشترك)

1. **قفل الـ drawer والـ dialog مش بيعمل animation في أغلب الحالات** (وده سبب مشكلة "الـ drawer close" اللي لسه مفتوحة).
   - الأنيميشن بيشتغل بس من زرار X وزرار Esc والضغط على الخلفية، لأنهم بيعدّوا على `requestClose()` جوه `DashboardUI.jsx:1155-1191`.
   - الحالات دي بتنادي `close` مباشرة، فالـ dialog بيتشال فجأة من غير أنيميشن (`DashboardUI.jsx:1353`):
     - كل أزرار Cancel (`AdminForms.jsx:121,208,316,…`)
     - الإغلاق بعد Submit (`AdminForms.jsx:34`)
     - زرار قفل منيو الموبايل (`DashboardHeader.jsx:203`)
     - روابط الـ nav
   - **الحل:** نوفّر `requestClose` عن طريق context (مثلًا `useDialogClose()`) ونستخدمه في كل الحالات دي.
2. **أي فشل في إعادة التحميل بيمسح الصفحة كلها.**
   - `if (resource.error) return <WorkspaceGate/>` بيشتغل حتى لو الداتا متحمّلة قبل كده (`AdminPage.jsx:222`، `ClientPage.jsx:172`).
   - النتيجة: خطأ شبكة لحظي بعد أي إجراء بيقفل الـ drawer ويضيّع الفورم.
   - **الحل:** نعرض الشاشة دي بس لما `!data`، وفي غير كده نعرض banner خطأ صغير فيه زرار Retry.
3. **ملف CSS متنسخ وبيبعد عن الأصل.**
   - `styles/dashboardPrimitives.css` نسخة من primitives الأدمن، متعرّفة تاني على `.ws-app`. وبعدين `client.css` بيعدّل عليها تالت مرة.
   - النتيجة: الـ panel والـ KPI والأزرار والجداول بقت مختلفة في القيم (الجدول تحت).
   - **الحل:** ملف `primitives.css` واحد على `:is(.ad-app, .ws-app)`، ونمسح النسختين.

### العميل

4. **قبول عرض سعر بيرفض العروض التانية من غير ما يقول.**
   - `clientState.js:263-270` بيرفض أوتوماتيك كل العروض Pending التانية على نفس الطلب. مثال: قبول CQ-05 بيرفض CQ-06.
   - رسالة التأكيد مش بتقول كده، ومش بتعرض المبلغ، والزرار مكتوب عليه "Confirm" بس (`ClientDetails.jsx:397`).
   - **الحل:** نكتب في التأكيد "Accept EGP 420,000"، ونضيف سطر "عرض CQ-06 هيتقفل".
5. **التحديث بعد أي إجراء مش بيستنى (API mode).**
   - `resource.reload()` من غير `await` (`ClientPage.jsx:212`).
   - النتيجة: بتظهر رسالة "Quotation accepted" والحالة لسه Pending، والأزرار شغالة، فالمستخدم ممكن يضغط مرتين.
   - **الحل:** `await` + نقفل الأزرار لحد ما التحديث يخلص.
6. **أجزاء دايمًا فاضية في الإنتاج.** مكتوب `activityItems: []` و `stocks: []` ثابتين (`ClientPage.jsx:159,166`).
   - "Workspace activity summary" والجرس وتاب Materials هيبانوا فاضيين دايمًا مع الداتا الحقيقية.
   - **الحل:** نحسب الداتا زي الـ demo، أو نخفي الأجزاء دي في API mode.
7. **صفحة المدفوعات من غير أي رصيد.**
   - العميل عنده عرضين مقبولين (EGP 1,850,000 و EGP 310,000)، والصفحة بتقول "Nothing here yet".
   - مفيش إجمالي، ولا المدفوع، ولا المتبقي، ولا المطلوب دفعه. الأدمن عنده الملخص ده (`PaymentsGrouped.jsx:40-65`).
   - **الحل:** نضيف شريط KPI فوق الصفحة: المعتمد / المدفوع / تحت المراجعة / المتبقي، لكل مشروع.

### الأدمن

8. **زرار "Assign engineer" بيتزنق في خانة الحالة على الموبايل.**
   - الزرار جوه `<Cell role="status">` (`SiteInspections.jsx:150-155`).
   - الخانة دي على الموبايل `position:absolute` و `max-width:104px` (`uxPolish.css:35-41`)، فالزرار بيركب على الـ badge.
   - **الحل:** ننقله لـ `Cell role="action"`.

---

## 🟠 أولوية متوسطة — توحيد الشكل مع الأدمن

| العنصر | الأدمن | العميل | المطلوب |
|---|---|---|---|
| كروت KPI (ديسكتوب) | 4 كروت منفصلة، رقم 30px، سهم وhover نحاسي | **شريط واحد** مقسوم بخطوط، والـ hover بيغيّر الخلفية بس (`client.css:223-245`) | نخليها كروت منفصلة زي الأدمن. الموبايل متطابق أصلًا |
| هيدر الـ Panel | `17px 21px`، h2 20px | `14px 16px`، h2 16px (`client.css:275-276`) | نمسح الـ override |
| زرار primary/secondary | min-height 39، hover بلون paper | 42، hover بلون sand (`client.css:217-218`) | نوحّد |
| زرار icon | 38×38 من غير حدود | 42×42 بحدود (`dashboardPrimitives.css:71-79`) | نوحّد |
| Padding الجدول | 21px | 18px | نوحّد |
| المبالغ في الجداول | محاذاة يمين (`Cell numeric`) | شمال (`ClientSections.jsx:224`) | `numeric` |
| عداد Pending | pill كهرماني "6 pending" | دايرة رمادي "3" | pill الأدمن |
| الـ Sidebar | مجموعات بتتفتح وتتقفل، 14px/600، خط accent للعنصر النشط | عناوين أقسام ثابتة، 13px/400، خلفية بس (`client.css:40-56`) | نوحّد الأحجام والـ active state |
| عنوان الصفحة | eyebrow + h1 `clamp(28px,3vw,44px)` | h1 أكبر `clamp(30px,3.1vw,47px)` (`client.css:352`) | نمسح الـ override |
| Radius | التوكنز | قيم ثابتة 4/7/8/9/10/11/12/14/16 في `client.css` | نستخدم `--radius-*` |

**جوه الأدمن نفسه فيه شكلين مختلفين لازم يتوحّدوا:**

9. **فيه تصميمين لكارت KPI.**
   - التصميم الأول: `.ad-metrics` في الـ Overview.
   - التصميم التاني: `.ad-pstock-stat` في ProjectStock وWarehouses وOffers وTasks وInspections وPayments. ده أفقي، والرقم أصغر، والأيقونة شكلها مختلف (`admin.css:2228-2309`).
   - **الحل:** `SummaryStat` (`components/GroupedCards.jsx`) ياخد شكل `.ad-metrics`.
10. **في Payments شريط الملخص جوه الـ panel**، فبيبقى فيه كروت ليها ظل جوه panel ليه ظل (`PaymentsGrouped.jsx:221`). باقي الموديولات بتحطه برّه.
11. **شكلين للـ status chip.** الـ Badge زوايته 6px، والـ pills (`.ad-pstock-status` و `.ad-so-price-pill`) دايرية، وأحيانًا الاتنين في نفس الصف. كمان `StatusPill` نسخة من `HealthChip`.
    - **الحل:** حالة المخزون تمشي على ألوان `Badge`، والـ pill يتساب للأعداد بس.
12. **معاني الـ Badge غلط في حالات.**
    - "In progress" و "Completed" الاتنين أخضر (`DashboardUI.jsx:144-151`)، يعني الشغل الجاري والمنتهي شكلهم واحد. في الـ Overview بتشوف "Completed" و "In progress" بنفس اللون.
    - "Requested" و "Overdue" و "Expired" بيقعوا على الرمادي.
    - **الحل:** "In progress" يبقى أزرق info، و "Requested" كهرماني، و "Overdue/Expired" أحمر.
13. **`.ad-count` لونه كهرماني (warning)** حتى في أعداد عادية زي "X of Y projects". لازم نسخة محايدة.
14. **أزرار الحذف والرفض شكلها primary** بلون الـ accent (`JobApplications.jsx:62`، `Modules.jsx:323`، `Details.jsx:606`). مفيش variant للخطر. نضيف `.ad-danger` ونكتب اسم الإجراء على الزرار.

---

## 🟠 متوسطة — تجربة الاستخدام (UX)

### العميل
15. **فيه "Pending actions" مش مستنية العميل أصلًا.** WR-14 ("Pending work request") مستني WASLA مش العميل، ومع ذلك معروض كأنه إجراء مطلوب منه.
16. **"Workspace activity summary" بيكرر نفس العناصر اللي في Pending actions** (CQ-05 و CQ-06 و WR-14).
    - كلهم روابط بنية بنفس الوزن ومن غير أيقونات.
    - والعمود اليمين بيخلص بدري فبيسيب مساحة فاضية كبيرة.
17. **العرضين CQ-05 و CQ-06 ليهم نفس العنوان** "Plot 19 Loading Bay Shelters" ومفيش "Option A/B" يفرّق بينهم.
    - كمان الجدول بيبدأ بالكود (CQ-05)، وصفحة Requests بتبدأ بالعنوان. لازم نوحّد.
    - وعمود Decision مكتوب فيه "Pending"، والأوضح يبقى "Awaiting your decision".
18. **فورمات Book inspection و Record payment:**
    - مفيش زرار Cancel (فورمات الأدمن فيها).
    - التحقق بيستخدم bubble المتصفح الافتراضي بدل رسالة جوه الفورم.
    - الـ Project select مفيهوش placeholder، فبيختار أول مشروع لوحده (`ClientDetails.jsx:103`).
    - المبلغ بيقبل صفر (`min="0"`).
    - شاشة المراجعة بتعرض "15000" بدل "EGP 15,000" (`DashboardUI.jsx:530-552`).
19. **التاريخ بفورمات أمريكي.**
    - حقول `date` و `datetime-local` بتعرض `mm/dd/yyyy`، والتاريخ الافتراضي للدفع ظاهر `12/05/2026`. المستخدم المصري هيقراه 12 مايو.
    - باقي التطبيق بيعرض "8 Dec 2026".
    - كمان التحقق بيقارن بتاريخ UTC (`waslaSchema.js:576`)، فدفعة النهارده بتترفض من 12 بالليل لـ 2 الصبح.
20. **المعاينات:**
    - الوقت اللي العميل طلبه مكتوب عليه "Scheduled" حتى لو الحالة Requested (`ClientSections.jsx:206`).
    - مفيش إلغاء للمعاينة.
    - الـ Reschedule من غير تأكيد.
    - وقت المعاينة بيختفي في الـ Overview وفي تفاصيل المشروع (`dateOf` بدل `visitOf`).
21. **بعد الدفع مفيش "الخطوة الجاية".** الدفعة المرفوضة مش بتظهر في Pending actions، ومفيش "Message about this payment".
22. **My Projects:** العداد "Current projects · 1 of 2" مش واضح، وتابات Current/Previous جنب البحث في مكان غريب.
23. **ترتيب القايمة:** Projects رقم 4 مع إنها أكتر صفحة هتتفتح بعد ما المشروع يبدأ.
    - شريط الموبايل فيه Overview و Requests و Projects بس. Quotations والدفع والرسايل مش موجودين.
    - **الاقتراح:** Overview ← My Projects ← Payments ← Inspections ← Messages ← (Requests و Quotations في مجموعة "قبل التنفيذ").
24. **مسميات مش موحّدة:**
    - اسم البوابة: "Client workspace" في الـ sidebar، و "Client Portal" في الـ breadcrumb، و "WASLA Client Portal" في الـ footer.
    - الـ casing: "Submit New Request" vs "Book inspection".
    - "manage Pending briefs" بـ P كابيتال.
    - عنوان كل الـ panels "Records".

### الأدمن
25. **جدول "Needs your decision":** عمود الطلب ضيق فالعنوان بيتكسر على سطرين، و "12 t" بتتقسم (الـ t لوحدها في سطر)، وعمود Requester فيه مساحة فاضية.
26. **التأخير مش باين جوه صف المهمة.** المهمة المتأخرة بتظهر بـ badge أخضر "In progress" (`DueDate` مبيرجعش تنبيه للتواريخ اللي فاتت)، والتأخير باين بس في هيدر الكارت.
27. **الأرقام بفورمات مختلفة في نفس الجدول.** `AnimatedNumber` بيعرض `12500` و `formatQty` بيعرض `12,500` (`StockBalancesGrouped.jsx:81,148-156`)، وكمان المخزن مفيش جنبه الوحدة.
28. **الفلوس بفورمات مختلفة.** `money()` مفيهاش عدد ثابت للكسور، فبيطلع "EGP 1,234.5" جنب "EGP 1,000". وسعة المخزن مفيهاش وحدة.
29. **Procurement overview:**
    - سطر الطلب نص عادي من غير هيدر.
    - أسماء الموردين UPPERCASE.
    - صف "Against target" مش ملوّن (فوق التارجت / تحته).
30. **Finance overview:** الملخص جملة نصية بدل شريط KPI زي باقي الأقسام.
31. **Management reports:** الرسوم بتعرض PR-101 بدل اسم المشروع، والعنوان مفيهوش أيقونة زي باقي الأقسام.
32. **Overview على الموبايل** بيعرض "Needs your decision" بس (`MobileOverview`). Site schedule والمشاريع والمخزون مش موجودين. لو ده مقصود، يبقى نضيف لينكات سريعة ليهم على الأقل.

### الاتنين
33. **أيقونة ↗ (لينك خارجي) على كل الروابط** مع إنها بتفتح drawer جوه الصفحة، فبتوحي إنها هتفتح تاب جديد. الأنسب `›` أو من غير أيقونة.
34. **أهداف اللمس أقل من 40px على التابلت (651–1100px)**، وده لأن الـ 44px بتتطبق بس على ≤650/740:
    - في الأدمن: `.ad-pager` و `.ad-link` و `.ad-review-btn` و `.ad-pstock-toggle` و `.ad-view-switch`.
    - في العميل: التابات و `.cl-text-link`.
    - **الحل:** `@media (pointer: coarse)`.

---

## 🟡 الوضع الداكن والوصول (Accessibility)

35. **العنصر النشط في الـ sidebar مش باين في الوضع الداكن.** خلفيته `--surface` (`#1b2124`) على rail لونه `#101416`، والتباين حوالي 1.1:1. **الحل:** خلفية `--nav-hover` وخط نحاسي.
36. **خلفية الـ dialog شبه مش باينة في الداكن** (`rgb(37 45 48/18%)`). **الحل:** حوالي `rgb(0 0 0/55%)`.
37. **ظلال ثابتة بقيم الوضع الفاتح** في `overview.css:80,641,709` و `admin.css:1827` و `client.css:130,189,211`. لازم تبقى توكنز.
38. **Focus ring على الهيرو الغامق تباينه ~2:1** (`#9a4128` على `#252d30`). **الحل:** `outline-color: var(--nav-focus)` جوه الهيرو.
39. **الجرس:** نقطة "فيه جديد" `aria-hidden` والـ label ثابت. **الحل:** "Open review inbox (3 pending)".
40. **`aria-label` على div من غير role** (KPI العميل، `ClientSections.jsx:126`)، و `role="progressbar"` جوه زرار الكارت (`GroupedCards.jsx`). الحالتين الـ screen reader مش بيقراهم.
41. **نص بيتقص من غير `title`:** اسم البروفايل، ونتايج البحث، وقيمة الـ select، ومعاينات الـ inbox.

---

## ⚪ تنضيف (منخفضة)

- **CSS ميت في `client.css`:** `cl-status` و `cl-password` و `cl-identity` و `cl-avatar` و `cl-messages-layout` و `cl-form-grid` وغيرهم.
- **قواعد متكررة ومتعارضة في `admin.css`:**
  - `.ad-pager` 38 vs 32
  - `.ad-request-icon` 40 vs 34
  - h1 الموبايل متعرّف مرتين
  - `.ad-charts` متعرّف 3 مرات
- **العميل بيستورد `money` و `dateText` و `day` من `pages/admin/*`.** مكانهم `utils/`.
- **"Clear" مش بيصفّر الترتيب**، فعداد الفلاتر بيفضل "(1)" (`ClientSections.jsx:254-259`).
- **مسميات مش موحّدة:**
  - "Clear" / "Clear filters" / "Clear search and filters"
  - "2 out" / "2 out of stock"
  - "Conductor" بدل "Engineer"
  - "click to filter" (غلط على اللمس، الأصح "Select to filter")
- **"Verified by" بتبان فاضية** بدل "—".
- **جدول مدفوعات الموردين 10 أعمدة** فبيعمل scroll أفقي على الديسكتوب.
- **أقسام ناقصة في العميل:**
  - Documents (عقود، رسومات، إيصالات، تقارير معاينة)
  - تاب Payments جوه المشروع
  - تاريخ المعاينات
  - رد على الشكوى
  - "Request a revised quotation" بعد رفض عرض

---

## ترتيب التنفيذ المقترح

1. **الـ dialog والـ drawer (نقطة 1) + شاشة الخطأ (نقطة 2):** إصلاحات صغيرة وتأثيرها كبير.
2. **قبول العروض والمدفوعات عند العميل (4، 5، 7، 18، 19):** دي قرارات فيها فلوس.
3. **ملف primitives واحد (نقطة 3)، وبعده توحيد كروت KPI والـ panels والـ badges (جدول المتوسط + 9–14):** دي اللي هتخلي العميل شكله زي الأدمن.
4. **الوضع الداكن والوصول، وبعدهم التنضيف.**
