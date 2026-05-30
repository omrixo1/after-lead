'use client'

import { LocaleContentSwitcher } from '@/components/legal/locale-content-switcher'
import { TermsContentAr } from '@/components/legal/terms/ar'
import { TermsContentEn } from '@/components/legal/terms/en'
import { TermsContentFr } from '@/components/legal/terms/fr'

const termsContent = {
  fr: TermsContentFr,
  en: TermsContentEn,
  ar: TermsContentAr,
}

export function TermsOfServiceContent() {
  return <LocaleContentSwitcher content={termsContent} />
}
