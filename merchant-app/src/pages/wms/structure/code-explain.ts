import { useI18n, type MessageKey } from '@/lib/i18n'

import type { CodePart } from './code-parts'

export const PART_COLOR: Record<CodePart, string> = {
  zone: 'text-neutral-500 dark:text-neutral-400',
  aisle: 'text-primary',
  rack: 'text-sky-600 dark:text-sky-300',
  level: 'text-violet-600 dark:text-violet-300',
  bin: 'text-emerald-600 dark:text-emerald-300',
}

export const PART_LABEL: Record<CodePart, MessageKey> = {
  zone: 'wms.shelves.part.zone',
  aisle: 'wms.shelves.part.aisle',
  rack: 'wms.shelves.part.rack',
  level: 'wms.shelves.part.level',
  bin: 'wms.shelves.part.bin',
}

/** "Allée A · Étagère 1 · Niveau 2 · Emplacement 3" (plain text, for tooltips). */
export function useExplainCode() {
  const { t } = useI18n()
  return (p: { aisle?: string | null; rackNo?: number | null; levelNo?: number | null; binNo?: number | null }) =>
    p.aisle && p.rackNo != null
      ? [
          t('wms.shelves.part.aisle', { v: p.aisle }),
          t('wms.shelves.part.rack', { v: p.rackNo }),
          p.levelNo != null ? t('wms.shelves.part.level', { v: p.levelNo }) : null,
          p.binNo != null ? t('wms.shelves.part.bin', { v: p.binNo }) : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : ''
}
