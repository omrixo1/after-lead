import type { Prisma } from '@prisma/client'

export type WebsitePresetSystemKey = 'home' | 'product' | 'cart' | 'collection'

export type WebsitePresetPage = {
  systemKey: WebsitePresetSystemKey
  sections: Prisma.InputJsonValue
}

export type WebsitePreset = {
  id: string
  name: string
  description: string
  previewImage: string
  theme: Prisma.InputJsonValue
  pages: WebsitePresetPage[]
}

export type WebsitePresetSummary = {
  id: string
  name: string
  description: string
  previewImage: string
}
