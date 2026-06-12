import type { Prisma } from '@prisma/client'

import sectionData from './section-data.json'
import type { WebsitePresetSystemKey } from './types'

type PresetPageExport = {
  systemKey: WebsitePresetSystemKey
  sections: Prisma.InputJsonValue
}

/** Sections exportées depuis le builder (`scripts/export-preset-sections.ts`). */
export function presetPageSections(
  presetId: string,
  systemKey: WebsitePresetSystemKey,
): Prisma.InputJsonValue {
  const pages = (sectionData as Record<string, PresetPageExport[]>)[presetId]
  const page = pages?.find((p) => p.systemKey === systemKey)
  return page?.sections ?? []
}
