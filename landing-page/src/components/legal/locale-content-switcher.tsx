'use client'

import type { ComponentType } from 'react'

import { useLocale } from '@/components/landing/locale-provider'
import type { Locale } from '@/lib/i18n/types'

type LocaleContentMap = Record<Locale, ComponentType>

export function LocaleContentSwitcher({ content }: { content: LocaleContentMap }) {
  const { locale } = useLocale()
  const Content = content[locale] ?? content.fr
  return <Content />
}
