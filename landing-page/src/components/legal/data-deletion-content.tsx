'use client'

import { LocaleContentSwitcher } from '@/components/legal/locale-content-switcher'
import { DataDeletionContentAr } from '@/components/legal/data-deletion/ar'
import { DataDeletionContentEn } from '@/components/legal/data-deletion/en'
import { DataDeletionContentFr } from '@/components/legal/data-deletion/fr'

const dataDeletionContent = {
  fr: DataDeletionContentFr,
  en: DataDeletionContentEn,
  ar: DataDeletionContentAr,
}

export function DataDeletionContent() {
  return <LocaleContentSwitcher content={dataDeletionContent} />
}
