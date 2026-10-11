import type { WebsitePresetSummary } from '@/dashboard/data/websitesSource'

/** Résumés alignés sur backend/src/websites/presets/catalog.ts (mode mock). */
export const MOCK_WEBSITE_PRESET_SUMMARIES: WebsitePresetSummary[] = [
  {
    id: 'cod-boutique',
    name: 'Boutique COD',
    description: 'Vitrine multi-produits claire — idéale pour catalogues COD classiques.',
    previewImage: '/website-presets/cod-boutique.svg',
  },
  {
    id: 'cod-mono',
    name: 'Mono-produit COD',
    description: 'Landing une offre, formulaire COD mis en avant — conversion directe.',
    previewImage: '/website-presets/cod-mono.svg',
  },
  {
    id: 'promo-flash',
    name: 'Promo flash',
    description: 'Urgence et offre limitée — parfait pour ventes flash et promos saisonnières.',
    previewImage: '/website-presets/promo-flash.svg',
  },
  {
    id: 'cosmetique-epure',
    name: 'Cosmétique épuré',
    description: 'Tons doux, mise en page aérée — soins, beauté et bien-être.',
    previewImage: '/website-presets/cosmetique-epure.svg',
  },
]
