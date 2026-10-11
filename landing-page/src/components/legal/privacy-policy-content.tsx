'use client'

import { LocaleContentSwitcher } from '@/components/legal/locale-content-switcher'
import { PrivacyContentAr } from '@/components/legal/privacy/ar'
import { PrivacyContentEn } from '@/components/legal/privacy/en'
import { PrivacyContentFr } from '@/components/legal/privacy/fr'

const privacyContent = {
  fr: PrivacyContentFr,
  en: PrivacyContentEn,
  ar: PrivacyContentAr,
}

export function PrivacyPolicyContent() {
  return <LocaleContentSwitcher content={privacyContent} />
}
