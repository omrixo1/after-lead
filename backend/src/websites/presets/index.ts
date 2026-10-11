import type { Prisma } from '@prisma/client'

import { applyWebsiteNameToDraftContent } from '../default-content'

import { WEBSITE_PRESETS } from './catalog'
import type { WebsitePreset, WebsitePresetSummary, WebsitePresetSystemKey } from './types'

export type { WebsitePreset, WebsitePresetSummary, WebsitePresetSystemKey } from './types'

export function listWebsitePresetSummaries(): WebsitePresetSummary[] {
  return WEBSITE_PRESETS.map(({ id, name, description, previewImage }) => ({
    id,
    name,
    description,
    previewImage,
  }))
}

export function getWebsitePresetById(id: string): WebsitePreset | null {
  const preset = WEBSITE_PRESETS.find((p) => p.id === id)
  return preset ?? null
}

/** Copie le contenu preset + applique le nom marchand (header/footer). */
export function buildPresetDraftContent(
  preset: WebsitePreset,
  systemKey: WebsitePresetSystemKey,
  websiteName: string,
): Prisma.InputJsonValue {
  const page = preset.pages.find((p) => p.systemKey === systemKey)
  if (!page) {
    return { sections: [] }
  }

  const sections = structuredClone(page.sections) as unknown[]
  return applyWebsiteNameToDraftContent({ sections }, websiteName)
}

export function clonePresetTheme(preset: WebsitePreset): Prisma.InputJsonValue {
  return structuredClone(preset.theme) as Prisma.InputJsonValue
}
