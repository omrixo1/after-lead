import type { Locale } from '@/lib/i18n/types'

export type LegalPageKey = 'privacy' | 'terms' | 'dataDeletion'

type LegalLabels = {
  lastUpdated: string
  toc: string
  privacy: string
  terms: string
  dataDeletion: string
  relatedTerms: string
  relatedPrivacy: string
}

export const legalPageTitles: Record<LegalPageKey, Record<Locale, string>> = {
  privacy: {
    fr: 'Politique de confidentialité',
    en: 'Privacy Policy',
    ar: 'سياسة الخصوصية',
  },
  terms: {
    fr: "Conditions générales d'utilisation",
    en: 'Terms of Service',
    ar: 'شروط الاستخدام',
  },
  dataDeletion: {
    fr: 'Suppression des données',
    en: 'Data Deletion',
    ar: 'حذف البيانات',
  },
}

export const legalLabels: Record<Locale, LegalLabels> = {
  fr: {
    lastUpdated: 'Dernière mise à jour',
    toc: 'Sommaire',
    privacy: 'Politique de confidentialité',
    terms: "Conditions générales d'utilisation",
    dataDeletion: 'Suppression des données',
    relatedTerms: "Conditions générales d'utilisation",
    relatedPrivacy: 'Politique de confidentialité',
  },
  en: {
    lastUpdated: 'Last updated',
    toc: 'Table of contents',
    privacy: 'Privacy Policy',
    terms: 'Terms of Service',
    dataDeletion: 'Data Deletion',
    relatedTerms: 'Terms of Service',
    relatedPrivacy: 'Privacy Policy',
  },
  ar: {
    lastUpdated: 'آخر تحديث',
    toc: 'فهرس المحتويات',
    privacy: 'سياسة الخصوصية',
    terms: 'شروط الاستخدام',
    dataDeletion: 'حذف البيانات',
    relatedTerms: 'شروط الاستخدام',
    relatedPrivacy: 'سياسة الخصوصية',
  },
}
