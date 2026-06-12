import type { DashboardMockStore, PageEditorContent } from './types'

/** Incrémenter pour invalider les stores mock persistés (hydratation / serveur Vite). */
export const MOCK_STORE_VERSION = 5

export const DEFAULT_WEBSITE_THEME: Record<string, unknown> = {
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

const DEFAULT_SECTIONS: PageEditorContent['sections'] = [
  {
    id: 'sec-header',
    type: 'header',
    props: {
      storeName: 'Ma boutique',
      showCart: true,
      cartIcon: 'shopping-bag',
      navItems: [
        { label: 'Accueil', linkType: 'page', pageRef: 'home' },
        { label: 'Produits', linkType: 'page', pageRef: 'collection' },
      ],
    },
    blocks: [],
  },
  {
    id: 'sec-rich-hero',
    type: 'richHero',
    props: {
      eyebrow: 'Paiement à la livraison · Tunisie',
      heading: 'Bienvenue — composez votre vitrine',
      highlightPhrase: 'composez votre vitrine',
      ctaLabel: 'Découvrir',
      ctaUrl: '#',
      showBullets: true,
      bullets: [{ text: 'Commandez en ligne et payez à la réception.' }],
    },
    blocks: [],
  },
  {
    id: 'sec-products',
    type: 'featuredProducts',
    props: {
      title: 'Produits',
      subtitle: 'Ajoutez des produits dans le catalogue.',
      productQuery: {
        source: 'manual',
        productIds: [],
        limit: 6,
      },
      columns: '3',
      showPrice: true,
      showBadge: true,
      showQuantity: true,
      ctaLabel: 'Commander',
    },
    blocks: [],
  },
  {
    id: 'sec-footer',
    type: 'footer',
    props: { copyright: '© Ma boutique' },
    blocks: [],
  },
]

const PLACEHOLDER_STORE_NAMES = new Set(['ma boutique', 'ma boutique tunisienne'])

function applyWebsiteBranding(
  sections: PageEditorContent['sections'],
  websiteName: string,
): void {
  const name = websiteName.trim()
  if (!name) return

  for (const section of sections) {
    if (section.type === 'header') {
      const current = String(section.props.storeName ?? '').trim().toLowerCase()
      if (!current || PLACEHOLDER_STORE_NAMES.has(current)) {
        section.props = { ...section.props, storeName: name }
      }
    }
    if (section.type === 'footer') {
      const current = String(section.props.copyright ?? '').trim().toLowerCase()
      if (!current || current === '© ma boutique' || current === 'ma boutique') {
        section.props = { ...section.props, copyright: `© ${name}` }
      }
    }
  }
}

/** Sections d’une seule page — pas de theme ni templates. */
export function defaultPageContent(websiteName?: string): PageEditorContent {
  const sections = structuredClone(DEFAULT_SECTIONS)
  if (websiteName?.trim()) {
    applyWebsiteBranding(sections, websiteName)
  }
  return { sections }
}

export function applyWebsiteNameToPageContent(
  content: PageEditorContent,
  websiteName: string,
): PageEditorContent {
  const sections = structuredClone(content.sections)
  applyWebsiteBranding(sections, websiteName)
  return { sections }
}

export function createInitialStore(): DashboardMockStore {
  return {
    schemaVersion: MOCK_STORE_VERSION,
    products: [],
    collections: [],
    websites: [],
    pages: [],
    pageContents: {},
    websiteThemes: {},
  }
}

export function isCurrentMockStoreVersion(store: DashboardMockStore): boolean {
  return store.schemaVersion === MOCK_STORE_VERSION
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function makeProductHandle(title: string): string {
  return slugify(title) || `produit-${Date.now()}`
}

export function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`
}
