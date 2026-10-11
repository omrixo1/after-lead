import type { Prisma } from '@prisma/client'

import sectionData from './presets/section-data.json'

export const DEFAULT_WEBSITE_THEME: Prisma.InputJsonValue = {
  colors: {
    primary: '#fc5a31',
    secondary: '#1a1b2e',
    background: '#ffffff',
    surface: '#f5f6f8',
    text: '#0d0d0d',
    textMuted: '#94a3b8',
    border: '#e2e8f0',
    success: '#3ebf7a',
  },
  fonts: { heading: 'nunito', body: 'nunito' },
  fontScale: 'normal',
  baseFontSize: 16,
  headingScale: 1.25,
  radius: 8,
  spacing: 'normal',
  buttonStyle: 'solid',
}

export const SYSTEM_PAGE_SEEDS = [
  { systemKey: 'home', name: 'Accueil', slug: '/' },
  { systemKey: 'product', name: 'Produit', slug: '/product' },
  { systemKey: 'cart', name: 'Panier', slug: '/cart' },
  { systemKey: 'collection', name: 'Collection', slug: '/collection' },
] as const

/** Aligné sur le preset `cod-boutique` — même source que le builder standalone. */
const DEFAULT_PRESET_ID = 'cod-boutique'

type PresetPageExport = {
  systemKey: string
  sections: unknown[]
}

const PLACEHOLDER_STORE_NAMES = new Set(['ma boutique', 'ma boutique tunisienne'])

function getPresetHomeSections(): unknown[] {
  const pages = (sectionData as Record<string, PresetPageExport[]>)[DEFAULT_PRESET_ID]
  const home = pages?.find((p) => p.systemKey === 'home')
  return structuredClone(home?.sections ?? [])
}

function applyWebsiteBranding(
  sections: Array<{ type?: string; props?: Record<string, unknown> }>,
  websiteName: string,
): void {
  const name = websiteName.trim()
  if (!name) return

  for (const section of sections) {
    if (section.type === 'header' && section.props) {
      const current = String(section.props.storeName ?? '').trim().toLowerCase()
      if (!current || PLACEHOLDER_STORE_NAMES.has(current)) {
        section.props.storeName = name
      }
    }
    if (section.type === 'footer' && section.props) {
      const current = String(section.props.copyright ?? '').trim().toLowerCase()
      if (!current || current === '© ma boutique' || current === 'ma boutique') {
        section.props.copyright = `© ${name}`
      }
    }
  }
}

/** Contenu d’une seule page — `{ sections }` uniquement (pas de theme ni templates). */
export function defaultDraftContent(
  _templateId?: string,
  websiteName?: string,
): Prisma.InputJsonValue {
  const sections = getPresetHomeSections() as Array<{
    type?: string
    props?: Record<string, unknown>
  }>
  if (websiteName?.trim()) {
    applyWebsiteBranding(sections, websiteName)
  }
  return { sections } as Prisma.InputJsonValue
}

export function applyWebsiteNameToDraftContent(
  content: { sections?: unknown[] },
  websiteName: string,
): Prisma.InputJsonValue {
  const sections = structuredClone(content.sections ?? []) as Array<{
    type?: string
    props?: Record<string, unknown>
  }>
  applyWebsiteBranding(sections, websiteName)
  return { sections } as Prisma.InputJsonValue
}
