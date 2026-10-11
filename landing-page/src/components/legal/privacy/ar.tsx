'use client'

import {
  LegalCallout,
  LegalList,
  LegalSection,
  LegalSubsection,
  LegalTable,
  LegalTableOfContents,
} from '@/components/landing/LegalPageLayout'
import { MailLink, legalVars as LEGAL } from '@/components/legal/shared'
import { LEGAL_LINKS } from '@/lib/legal'

const {
  appName,
  companyName,
  companyAddress,
  contactEmail,
  privacyEmail,
  effectiveDate,
  siteUrl,
} = LEGAL

const TOC = [
  { id: 'section-1', label: 'من نحن؟' },
  { id: 'section-2', label: 'البيانات المجمّعة ومصادرها' },
  { id: 'section-3', label: 'أغراض المعالجة وأسسها القانونية' },
  { id: 'section-4', label: 'تكامل Shopify — تفاصيل المعالجة' },
  { id: 'section-5', label: 'تكامل Meta Ads — تفاصيل المعالجة' },
  { id: 'section-6', label: 'مشاركة البيانات' },
  { id: 'section-7', label: 'أمن البيانات' },
  { id: 'section-8', label: 'الاحتفاظ بالبيانات' },
  { id: 'section-9', label: 'حقوقك (RGPD والقانون التونسي)' },
  { id: 'section-10', label: 'حذف بيانات Meta' },
  { id: 'section-11', label: 'ملفات تعريف الارتباط والتخزين المحلي' },
  { id: 'section-12', label: 'القُصّر' },
  { id: 'section-13', label: 'تعديلات السياسة' },
  { id: 'section-14', label: 'اتصل بنا' },
]

export function PrivacyContentAr() {
  return (
    <>
      <LegalCallout>لا تبيع {companyName}{' '}بياناتك أبدًا.</LegalCallout>

      <LegalTableOfContents title="فهرس المحتويات" items={TOC} />

      <p>
        توضّح سياسة الخصوصية هذه («&nbsp;السياسة&nbsp;») كيف تجمع {companyName}{' '}(«&nbsp;نحن&nbsp;»،
        «&nbsp;لنا&nbsp;») وتستخدم وتشارك وتحتفظ بـ وتُؤمّن البيانات الشخصية والبيانات التجارية
        المعالَجة عبر منصة {appName}{' '}(«&nbsp;الخدمة&nbsp;»)، المتاحة على{' '}
        <a href={siteUrl} className="text-brand hover:underline">
          afterlead.io
        </a>
        . تاريخ السريان: {effectiveDate}.
      </p>

      <LegalSection id="section-1" title="1. من نحن؟">
        <p>
          {companyName}{' '}هي ناشرة لبرنامج SaaS ERP مخصّص لتجّار التجارة الإلكترونية العاملين بنظام
          الدفع عند الاستلام (COD)، وأساسًا في منطقة الشرق الأوسط وشمال أفريقيا.
        </p>
        <p>
          تعمل {companyName}{' '}بصفة{' '}
          <strong className="text-foreground">مسؤولة عن المعالجة</strong> بموجب اللائحة (EU)
          2016/679 (RGPD) فيما يخص البيانات الشخصية التي تحدّدها وتعالجها عبر الخدمة.
        </p>
        <p>
          <strong className="text-foreground">العنوان:</strong> {companyAddress}
          <br />
          <strong className="text-foreground">جهة اتصال الخصوصية / DPO:</strong>{' '}
          <MailLink email={privacyEmail} />
        </p>
        <p>
          {companyName}{' '}ناشرة برمجيات مستقلة. لسنا تابعين لـ Shopify Inc. أو Meta Platforms Inc.،
          ولا معتمدين منهما، ولا شركاء رسميين لهما.
        </p>
      </LegalSection>

      <LegalSection id="section-2" title="2. البيانات المجمّعة ومصادرها">
        <LegalSubsection title="2.1 بيانات الحساب (المقدّمة عند التسجيل)">
          <LegalList
            items={[
              'الاسم الكامل وعنوان البريد الإلكتروني',
              'كلمة المرور — مخزّنة بصيغة مُجزّأة (hashed) عبر bcrypt (cost factor 12)، وليست بصيغة نصّ واضح',
              'تسجيل الدخول عبر Google OAuth: معرّف Google، واسم العرض، وعنوان البريد الإلكتروني',
              'رقم الهاتف (اختياري)',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.2 بيانات المتجر والطلبات (عبر التكاملات)">
          <LegalList
            items={[
              'عبر Shopify: الطلبات (الرقم، المبلغ، الحالة، المنتجات)، ومعلومات المنتجات، وبيانات التسليم للعميل (الاسم، الهاتف، العنوان) المرسلة من متجرك',
              'عبر الإدخال اليدوي COD: الطلبات المُنشأة مباشرة في After Lead بواسطة فريقك',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.3 بيانات تأكيد COD">
          <LegalList
            items={[
              'سجل المكالمات (الطابع الزمني، الحالة، الوكيل المُعيَّن)',
              'أسباب التأكيد أو الإلغاء',
              'ملاحظات وتعليقات الوكلاء',
              'أرقام هواتف العملاء (يقدّمها التاجر في إطار عمليات COD)',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.4 بيانات Meta Ads الإعلانية">
          <p>فقط إذا ربطت حساب Meta Ads:</p>
          <LegalList
            items={[
              'مقاييس مجمّعة حسب الحملة: النفقات، مرات الظهور، النقرات، المشتريات، CPM، CPC، CTR',
              'معرّفات وأسماء الحملات الإعلانية',
              'عملة حساب الإعلانات',
            ]}
          />
          <p>لا يصل {appName}{' '}إلى:</p>
          <LegalList
            items={[
              'ملفات Facebook للمستخدمين النهائيين',
              'الجماهير المخصّصة (Custom Audiences)',
              'المواد الإبداعية للإعلانات (صور، فيديوهات، نصوص)',
              'البيانات الشخصية للأشخاص الذين شاهدوا إعلاناتك',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.5 بيانات المخزون واللوجستيات">
          <LegalList
            items={[
              'المنتجات، وSKU، ومستويات المخزون',
              'حركات المخزون (الوارد، الصادر، المرتجعات)',
              'المستودعات وإعدادات التنفيذ (fulfillment)',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.6 البيانات التقنية المجمّعة تلقائيًا">
          <LegalList
            items={[
              'عنوان IP (الأمن والتموضع الجغرافي التقريبي)',
              'User-agent ونوع المتصفّح',
              'معرّفات الجلسة (JWT — قابلة للإلغاء في قاعدة البيانات)',
              'سجلات النشاط والتدقيق (إجراءات المستخدمين)',
              'طوابع زمنية لتسجيل الدخول',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.7 البيانات المالية والموارد البشرية">
          <LegalList
            items={[
              'ملخّصات مالية (الإيرادات، الهوامش، التكاليف) مُدخلة أو محسوبة في الخدمة',
              'أجور الفريق (مبالغ بالدينار التونسي TND يُدخلها التاجر)',
              'المصاريف المهنية المُصرّح بها',
            ]}
          />
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-3" title="3. أغراض المعالجة وأسسها القانونية">
        <LegalTable
          headers={['الغرض', 'الأساس القانوني']}
          rows={[
            ['تقديم خدمة ERP', 'تنفيذ العقد'],
            ['مزامنة طلبات Shopify', 'تنفيذ العقد'],
            ['عرض مقاييس Meta Ads', 'تنفيذ العقد'],
            ['تأكيد COD واللوجستيات', 'تنفيذ العقد'],
            ['الأمن ومنع الاحتيال', 'مصلحة مشروعة'],
            ['تحسين الخدمة (تحليلات مجمّعة ومجهولة الهوية)', 'مصلحة مشروعة'],
            ['اتصالات الخدمة (الصيانة، الحوادث، الفوترة)', 'مصلحة مشروعة'],
            ['الامتثال للالتزامات القانونية', 'التزام قانوني'],
            ['التسويق المباشر (النشرات، العروض)', 'الموافقة — عند الاقتضاء'],
          ]}
        />
      </LegalSection>

      <LegalSection id="section-4" title="4. تكامل Shopify — تفاصيل المعالجة">
        <p>
          توضّح هذه الفقرة معالجة بيانات Shopify، وفق متطلبات Shopify App Store.
        </p>
        <LegalList
          items={[
            `يصل ${appName} إلى متجرك عبر OAuth 2.0 Shopify، بموافقتك الصريحة`,
            'النطاقات المطلوبة (الحد الأدنى الضروري): read_orders، write_orders (إدارة الطلبات)، read_products (catalogue)، read_inventory (المخزون)، read_customers (معلومات التسليم فقط)',
            `لا يخزّن ${appName} أبدًا بيانات بطاقات بنكية أو معلومات الدفع`,
            'تُستخدم بيانات عملاء Shopify (الاسم، الهاتف، العنوان) حصريًا للتسليم COD والعمليات المرتبطة',
          ]}
        />
        <p className="font-medium text-foreground">Webhooks RGPD لـ Shopify مُنفَّذة ونشطة:</p>
        <LegalList
          items={[
            'customers/data_request — الرد خلال ثلاثين (30) يومًا',
            'customers/redact — الحذف أو إخفاء الهوية خلال ثلاثين (30) يومًا',
            'shop/redact — الحذف الكامل لبيانات المتجر خلال ثلاثين (30) يومًا',
          ]}
        />
        <LegalList
          items={[
            'الإلغاء: Shopify Admin → التطبيقات → After Lead → حذف',
            'بعد الإلغاء: توقّف المعالجة النشطة خلال أربع وعشرين (24) ساعة',
            'حذف بيانات Shopify المخزّنة خلال ثلاثين (30) يومًا',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-5" title="5. تكامل Meta Ads — تفاصيل المعالجة">
        <p>
          توضّح هذه الفقرة معالجة بيانات Meta، وفق متطلبات Meta App Review وسياسة Meta Platform
          Policy.
        </p>
        <LegalList
          items={[
            `يصل ${appName} إلى Meta Marketing API بموافقتك الصريحة عبر OAuth Meta`,
            'الأذونات المطلوبة: ads_read (قراءة مقاييس الحملات)؛ ads_management فقط إذا فعّلت هذه الميزة صراحةً',
            'البيانات المقروءة: مقاييس حملات مجمّعة (النفقات، مرات الظهور، النقرات، المشتريات) — دون بيانات شخصية لمستخدمي Facebook',
            'الاستخدام الحصري: عرض أداء إعلاناتك في لوحة تحكم After Lead',
          ]}
        />
        <p>تلتزم {companyName}{' '}بـ:</p>
        <LegalList
          items={[
            'عدم بيع بيانات Meta لأطراف ثالثة',
            'عدم استخدام بيانات Meta لأغراض غير تقديم الخدمة',
            'احترام سياسة Meta Platform Policy',
            'الحفاظ على webhook حذف RGPD نشطًا، مع التحقق من signed_request (HMAC) في كل callback',
          ]}
        />
        <LegalList
          items={[
            'الإلغاء: إعدادات Meta Business → التكاملات → After Lead → إزالة الوصول؛ أو الإعدادات → التكاملات في After Lead',
            'بعد الإلغاء: حذف مقاييس Meta المتزامنة خلال ثلاثين (30) يومًا',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-6" title="6. مشاركة البيانات">
        <LegalCallout>لا تبيع {companyName}{' '}بياناتك أبدًا.</LegalCallout>
        <p>
          تقتصر المشاركة على المعالِجين من الباطن الضروريين لتشغيل الخدمة:
        </p>
        <LegalTable
          headers={['المعالِج من الباطن', 'الدور', 'الموقع', 'السياسة']}
          rows={[
            ['Supabase (PostgreSQL)', 'قاعدة البيانات', 'EU (Frankfurt)', 'supabase.com/privacy'],
            ['AWS S3', 'تخزين الملفات', 'EU', 'aws.amazon.com/privacy'],
            ['Cloudflare', 'CDN، الأمن، DNS', 'Global', 'cloudflare.com/privacy'],
            ['Shopify', 'مزامنة المتجر', 'Canada / Global', 'shopify.com/legal/privacy'],
            ['Meta Platforms', 'واجهة الإعلانات', 'United States', 'facebook.com/privacy'],
          ]}
        />
        <p>
          تُنظَّم عمليات النقل إلى دول ثالثة بموجب بنود تعاقدية قياسية (SCC) متوافقة مع RGPD، أو
          بآليات نقل معترف بها من المفوضية الأوروبية.
        </p>
      </LegalSection>

      <LegalSection id="section-7" title="7. أمن البيانات">
        <LegalCallout>
          عزل تقني مضمون لكل tenant — كل مؤسسة تصل فقط إلى بياناتها الخاصة.
        </LegalCallout>
        <LegalList
          items={[
            'التشفير أثناء النقل: TLS 1.2+ على جميع الاتصالات',
            'كلمات المرور: مُجزّأة عبر bcrypt (cost factor 12)',
            'المصادقة: JWT مع جلسات قابلة للإلغاء في قاعدة البيانات',
            'عزل البيانات: كل tenant (مؤسسة) يصل فقط إلى بياناته — يُطبَّق التحقق في كل طلب',
            'مفاتيح API ورموز التكامل: مخزّنة مشفّرة، ولا تُعرَض بصيغة نصّ واضح',
            'الاستضافة: بنية Contabo EU مخصّصة (ألمانيا)',
            'النسخ الاحتياطي: تلقائي عبر Supabase، ومشفّر',
            'سجلات التدقيق: تُسجَّل جميع الإجراءات الحسّاسة',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-8" title="8. الاحتفاظ بالبيانات">
        <LegalCallout>
          حذف البيانات خلال 30 يومًا عند الطلب أو بعد إغلاق الحساب.
        </LegalCallout>
        <LegalTable
          headers={['نوع البيانات', 'مدة الاحتفاظ']}
          rows={[
            ['بيانات الحساب', 'مدة الحساب النشط'],
            ['الطلبات وسجل COD', 'مدة الحساب النشط'],
            ['جلسات المصادقة', '30 يومًا'],
            ['سجلات التدقيق', '12 شهرًا'],
            ['مقاييس Meta Ads', 'مدة الحساب النشط (أو حتى قطع اتصال Meta)'],
            ['البيانات بعد إغلاق الحساب', 'الحذف خلال 30 يومًا'],
            ['النسخ الاحتياطية', 'المسح خلال 90 يومًا'],
          ]}
        />
        <p>
          عند طلب الحذف، يُنفَّذ مسح كامل خلال ثلاثين (30) يومًا. يُرسَل إليك تأكيد عبر البريد
          الإلكتروني مع رقم مرجعي عند اكتمال المعالجة.
        </p>
      </LegalSection>

      <LegalSection id="section-9" title="9. حقوقك (RGPD والقانون التونسي)">
        <p>
          وفق RGPD والقانون التونسي رقم 2004-63 المتعلق بحماية المعطيات الشخصية، لك الحقوق
          التالية:
        </p>
        <LegalList
          items={[
            'حق الوصول: الحصول على نسخة من بياناتك',
            'حق التصحيح: تصحيح البيانات غير الدقيقة أو غير المكتملة',
            'حق المحو: طلب حذف بياناتك',
            'حق التقييد: تقييد بعض عمليات المعالجة',
            'حق قابلية النقل: استلام بياناتك بصيغة منظّمة (JSON / CSV)',
            'حق الاعتراض: الاعتراض على المعالجة المبنية على المصلحة المشروعة',
            'حق سحب الموافقة: في أي وقت، دون الإخلال بمشروعية المعالجة السابقة',
          ]}
        />
        <p>
          لممارسة حقوقك: <MailLink email={privacyEmail} />
          <br />
          الحد الأقصى لمدة الرد: ثلاثون (30) يومًا.
        </p>
        <p className="font-medium text-foreground">تقديم شكوى إلى جهة رقابية:</p>
        <LegalList
          items={[
            'فرنسا / EU: CNIL — cnil.fr',
            'تونس: INPDP — inpdp.nat.tn',
            'بلدان أخرى: الجهة المحلية المختصة بحماية البيانات',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-10" title="10. حذف بيانات Meta على وجه التحديد">
        <p>
          تنفّذ {companyName}{' '}callback حذف بيانات RGPD الخاص بـ Meta وفق متطلبات Meta Platform
          Policy:
        </p>
        <LegalList
          items={[
            'رابط callback: https://api.afterlead.io/meta/gdpr/deletion',
            'التحقق: التحقق من توقيع HMAC signed_request في كل طلب',
            'المدة: المعالجة خلال اثنتين وسبعين (72) ساعة، والحذف الكامل خلال ثلاثين (30) يومًا',
            'التأكيد: رمز مرجعي يُقدَّم إلى Meta و، عند الطلب، إلى المستخدم',
          ]}
        />
        <p className="font-medium text-foreground">لحذف بيانات Meta يدويًا:</p>
        <LegalList
          items={[
            'قطع اتصال Meta في After Lead → الإعدادات → التكاملات',
            'إرسال طلب إلى privacy@afterlead.io',
            'استخدام صفحة afterlead.io/data-deletion (تعليمات الحذف — انظر الرابط أدناه)',
          ]}
        />
        <p>
          الصفحة المخصّصة:{' '}
          <a href={LEGAL_LINKS.dataDeletion} className="text-brand hover:underline">
            afterlead.io{LEGAL_LINKS.dataDeletion}
          </a>
        </p>
      </LegalSection>

      <LegalSection id="section-11" title="11. ملفات تعريف الارتباط والتخزين المحلي">
        <LegalList
          items={[
            'ملفات تعريف ارتباط الجلسة: للمصادقة فقط (سمة httpOnly)',
            'localStorage في المتصفّح: تفضيلات الواجهة وذاكرة التخزين المؤقت للجلسة (دون بيانات شخصية حسّاسة)',
            'لا ملفات تعريف ارتباط إعلانية أو تتبّع من أطراف ثالثة',
            'لا pixel Facebook / Meta في صفحاتنا التسويقية أو التطبيقية',
          ]}
        />
        <p>
          يمنع تعطيل ملفات تعريف الارتباط الأساسية تسجيل الدخول إلى الخدمة. يستخدم الموقع التعريفي
          (afterlead.io) تخزينًا محليًا محدودًا بتفضيلات المظهر واللغة.
        </p>
      </LegalSection>

      <LegalSection id="section-12" title="12. القُصّر">
        <p>
          الخدمة مخصّصة حصريًا للمهنيين البالغين (18 سنة كحد أدنى). لا تجمع {companyName}{' '}عن
          قصد بيانات شخصية لقُصّر. إذا اعتقدت أن قاصرًا أرسل إلينا بيانات، تواصل مع{' '}
          <MailLink email={privacyEmail} />.
        </p>
      </LegalSection>

      <LegalSection id="section-13" title="13. تعديلات السياسة">
        <LegalList
          items={[
            'التعديلات الجوهرية: إشعار عبر البريد الإلكتروني قبل ثلاثين (30) يومًا من تاريخ السريان',
            'التعديلات الطفيفة (توضيحات، امتثال): تحديث التاريخ في أعلى الصفحة',
            'الإصدارات السابقة متاحة عند الطلب عبر privacy@afterlead.io',
          ]}
        />
        <p>
          ندعوك لمراجعة هذه الصفحة بانتظام. يُعدّ استمرار استخدام الخدمة بعد تاريخ السريان قبولًا
          للسياسة المُعدَّلة، ما لم تُبدِ اعتراضًا ضمن المهل المحدّدة.
        </p>
      </LegalSection>

      <LegalSection id="section-14" title="14. اتصل بنا">
        <p>
          <strong className="text-foreground">مسؤول المعالجة</strong>
          <br />
          {companyName}
          <br />
          {companyAddress}
        </p>
        <LegalList
          items={[
            `الخصوصية / RGPD: ${privacyEmail}`,
            `الاتصال العام: ${contactEmail}`,
            'مدة الرد: اثنتان وسبعون (72) ساعة لطلبات البيانات؛ خمسة (5) أيام عمل للطلبات الأخرى',
          ]}
        />
        <p>
          مستندات ذات صلة:{' '}
          <a href={LEGAL_LINKS.terms} className="text-brand hover:underline">
            شروط الخدمة
          </a>
        </p>
      </LegalSection>
    </>
  )
}
