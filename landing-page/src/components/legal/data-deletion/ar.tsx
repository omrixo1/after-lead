'use client'

import {
  LegalCallout,
  LegalList,
  LegalSection,
} from '@/components/landing/LegalPageLayout'
import { legalVars as LEGAL } from '@/components/legal/shared'
import { LEGAL_LINKS } from '@/lib/legal'

const { appName, companyName, companyAddress, contactEmail, privacyEmail } = LEGAL

export function DataDeletionContentAr() {
  return (
    <>
      <p>
        تصف هذه الصفحة كيفية حذف البيانات الشخصية والتجارية التي تعالجها {appName}. للتفاصيل القانونية
        الكاملة، راجع{' '}
        <a href={LEGAL_LINKS.privacySection10} className="text-brand hover:underline">
          سياسة الخصوصية
        </a>
        .
      </p>

      <LegalCallout>
        حذف البيانات خلال 30 يومًا عند الطلب — تأكيد عبر البريد الإلكتروني مع رقم مرجعي.
      </LegalCallout>

      <LegalSection id="meta" title="حذف بيانات Meta Ads">
        <p>
          إذا ربطت حساب Meta Ads بـ {appName}، يمكنك حذف مقاييس الإعلانات المتزامنة بإحدى الطرق
          التالية:
        </p>
        <LegalList
          items={[
            'قطع الاتصال بـ Meta في After Lead → الإعدادات → التكاملات',
            'إلغاء الوصول في Meta Business → الإعدادات → التكاملات → After Lead → حذف',
            `إرسال طلب إلى ${privacyEmail} مع عنوان البريد الإلكتروني لحساب After Lead`,
          ]}
        />
        <p>
          تنفّذ {companyName}{' '}callback RGPD الخاص بـ Meta على العنوان{' '}
          <code className="rounded bg-surface px-1.5 py-0.5 text-xs text-foreground">
            https://api.afterlead.io/meta/gdpr/deletion
          </code>
          . تُعالَج الطلبات الصادرة عن Meta خلال 72 ساعة؛ ويُكتمل الحذف خلال 30 يومًا.
        </p>
      </LegalSection>

      <LegalSection id="shopify" title="حذف بيانات Shopify">
        <p>لحذف بيانات متجر Shopify المخزّنة في {appName}:</p>
        <LegalList
          items={[
            'Shopify Admin → التطبيقات → After Lead → حذف التطبيق',
            `أو طلب الحذف عبر ${privacyEmail}`,
          ]}
        />
        <p>
          بعد الإلغاء، يتوقف المعالجة النشطة خلال 24 ساعة. تُحذف بيانات Shopify خلال 30 يومًا وفق
          webhooks RGPD لـ Shopify (customers/redact، shop/redact).
        </p>
      </LegalSection>

      <LegalSection id="account" title="حذف حساب After Lead">
        <p>لطلب إغلاق حسابك وحذف جميع بياناتك:</p>
        <LegalList
          items={[
            `إرسال بريد إلكتروني إلى ${privacyEmail} من العنوان المرتبط بحسابك`,
            'كتابة «طلب حذف الحساب» في موضوع الرسالة',
            'ذكر اسم مؤسستك / متجرك إن وُجد',
          ]}
        />
        <p>
          سنرسل تأكيدًا مع رقم مرجعي. يُنفَّذ الحذف الكامل خلال 30 يومًا؛ وتُمسح النسخ الاحتياطية خلال
          90 يومًا.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="اتصل بنا">
        <p>
          <strong className="text-foreground">{companyName}</strong>
          <br />
          {companyAddress}
        </p>
        <LegalList
          items={[
            `طلبات الحذف / RGPD: ${privacyEmail}`,
            `الاتصال العام: ${contactEmail}`,
            'مدة الرد: 72 ساعة للطلبات المتعلقة بالبيانات',
          ]}
        />
      </LegalSection>
    </>
  )
}
