import { useCallback } from 'react'
import { resolveStageName, STAGE_STATUS_LABELS, type AppLocale, type StageLabelSource } from '@afterlead/shared'

import { useI18n, type MessageKey } from '@/lib/i18n'

type Translate = (key: MessageKey) => string

export type { StageLabelSource }

/** `workflow.status.*` key of an order status, or null when the status has no label. */
export function workflowStatusKey(status: string | null | undefined): MessageKey | null {
  return status && STAGE_STATUS_LABELS[status] ? (`workflow.status.${status}` as MessageKey) : null
}

/** Translated label of an order status; falls back to the server label, then the raw code. */
export function orderStatusText(status: string, t: Translate, fallback?: string | null): string {
  const key = workflowStatusKey(status)
  return key ? t(key) : fallback || status
}

export function stageLabel(stage: StageLabelSource, locale: AppLocale, t: Translate): string {
  return resolveStageName(stage, locale, (status) => {
    const key = workflowStatusKey(status)
    return key ? t(key) : null
  })
}

/** Display name of a stage in the user's language (override > custom name > status label). */
export function useStageLabel() {
  const { locale, t } = useI18n()
  return useCallback((stage: StageLabelSource) => stageLabel(stage, locale, t), [locale, t])
}
