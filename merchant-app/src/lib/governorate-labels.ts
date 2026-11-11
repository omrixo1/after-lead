import { useCallback } from 'react'
import { governorateLabel } from '@afterlead/shared'
import { useI18n } from '@/lib/i18n'

export { governorateLabel }

export function useGovernorateLabel() {
  const { locale } = useI18n()
  return useCallback((value: string | null | undefined) => governorateLabel(value, locale), [locale])
}
