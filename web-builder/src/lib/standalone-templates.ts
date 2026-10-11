/**
 * Templates du mode standalone (`localhost:3005` sans ERP).
 * Source unique : preset `cod-boutique` dans section-data.json (même contenu que l’API).
 * Ne pas dupliquer manuellement — régénérer via `npm run export-presets`.
 */
import presetSections from '../../../backend/src/websites/presets/section-data.json'

import type { Section, Template } from '@/types'

export const STANDALONE_PRESET_ID = 'cod-boutique'

const TEMPLATE_NAMES: Record<string, string> = {
  home: 'Accueil',
  product: 'Produit',
  cart: 'Panier',
  collection: 'Collection',
}

type PresetPageExport = {
  systemKey: string
  sections: Section[]
}

export function buildStandaloneTemplates(): Template[] {
  const pages = (presetSections as Record<string, PresetPageExport[]>)[
    STANDALONE_PRESET_ID
  ]
  if (!pages?.length) return []

  return pages.map((page) => ({
    id: page.systemKey,
    name: TEMPLATE_NAMES[page.systemKey] ?? page.systemKey,
    sections: structuredClone(page.sections) as Section[],
  }))
}
