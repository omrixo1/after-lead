/**
 * Exporte les variantes intégrées (props + blocs) depuis le registre builder.
 * Usage: npx tsx scripts/export-section-variants.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

;(import.meta as { env?: Record<string, string> }).env = {
  VITE_DASHBOARD_API_URL: 'http://localhost:5002',
  ...(import.meta as { env?: Record<string, string> }).env,
}

const { buildSection } = await import('../src/lib/section-factory.ts')

const __dirname = dirname(fileURLToPath(import.meta.url))

type VariantDef = {
  id: string
  sectionType: string
  label: string
  thumbnail: string
  props?: Record<string, unknown>
  blocks?: Array<{ id: string; type: string; props?: Record<string, unknown> }>
}

function exportVariant(def: VariantDef) {
  const section = buildSection(
    def.sectionType as Parameters<typeof buildSection>[0],
    'variant-export',
    { props: def.props, blocks: def.blocks },
  )
  return {
    id: def.id,
    sectionType: def.sectionType,
    label: def.label,
    thumbnail: def.thumbnail,
    scope: 'builtin' as const,
    props: section.props,
    blocks: section.blocks.map((b) => ({ type: b.type, props: b.props })),
  }
}

const VARIANT_DEFS: VariantDef[] = [
  // ——— richHero ———
  {
    id: 'richHero-image-right',
    sectionType: 'richHero',
    label: 'Hero — image à droite',
    thumbnail: '/section-variants/rich-hero-image-right.svg',
    props: {
      imagePosition: 'right',
      heading: 'Commandez en ligne, payez à la réception',
      highlightPhrase: 'payez à la réception',
    },
  },
  {
    id: 'richHero-image-left',
    sectionType: 'richHero',
    label: 'Hero — image à gauche',
    thumbnail: '/section-variants/rich-hero-image-left.svg',
    props: {
      imagePosition: 'left',
      mobileImageFirst: true,
      heading: 'Votre boutique COD en Tunisie',
      highlightPhrase: 'en Tunisie',
    },
  },
  {
    id: 'richHero-centered-minimal',
    sectionType: 'richHero',
    label: 'Hero — centré minimal',
    thumbnail: '/section-variants/rich-hero-centered.svg',
    props: {
      showBullets: false,
      layoutContentAlign: 'center',
      imageUrl: '',
      heading: 'Une offre claire, une commande simple',
      highlightPhrase: 'une commande simple',
      eyebrow: 'Livraison 24–48h',
    },
  },
  {
    id: 'richHero-primary-banner',
    sectionType: 'richHero',
    label: 'Hero — bandeau primaire',
    thumbnail: '/section-variants/rich-hero-primary.svg',
    props: {
      appearanceBackground: 'theme:primary',
      appearanceText: 'theme:background',
      heading: 'Profitez de l’offre du moment',
      highlightPhrase: 'offre du moment',
      ctaLabel: 'J’en profite',
    },
  },
  {
    id: 'richHero-promo-urgent',
    sectionType: 'richHero',
    label: 'Hero — promo urgente',
    thumbnail: '/section-variants/rich-hero-promo.svg',
    props: {
      eyebrow: '🔥 Stock limité',
      heading: 'Dernières pièces — commandez avant minuit',
      highlightPhrase: 'avant minuit',
      appearanceBackground: 'theme:secondary',
      appearanceText: 'theme:background',
      ctaLabel: 'Commander maintenant',
    },
  },
  // ——— trustBar ———
  {
    id: 'trustBar-default',
    sectionType: 'trustBar',
    label: 'Confiance — 4 icônes',
    thumbnail: '/section-variants/trust-bar-default.svg',
  },
  {
    id: 'trustBar-compact',
    sectionType: 'trustBar',
    label: 'Confiance — compact',
    thumbnail: '/section-variants/trust-bar-compact.svg',
    props: {
      layoutPaddingTop: 16,
      layoutPaddingBottom: 16,
      items: [
        { icon: 'truck', label: 'Livraison rapide' },
        { icon: 'card', label: 'COD' },
        { icon: 'shield', label: 'Authentique' },
      ],
    },
  },
  {
    id: 'trustBar-surface',
    sectionType: 'trustBar',
    label: 'Confiance — fond surface',
    thumbnail: '/section-variants/trust-bar-surface.svg',
    props: { appearanceBackground: 'theme:surface' },
  },
  {
    id: 'trustBar-primary',
    sectionType: 'trustBar',
    label: 'Confiance — bandeau primaire',
    thumbnail: '/section-variants/trust-bar-primary.svg',
    props: {
      appearanceBackground: 'theme:primary',
      appearanceText: 'theme:background',
    },
  },
  // ——— featuredProducts ———
  {
    id: 'featuredProducts-grid-3',
    sectionType: 'featuredProducts',
    label: 'Produits — grille 3 colonnes',
    thumbnail: '/section-variants/products-grid-3.svg',
    props: {
      title: 'Nos best-sellers',
      subtitle: 'Sélectionnés pour vous — paiement à la livraison.',
      columns: '3',
    },
  },
  {
    id: 'featuredProducts-grid-2',
    sectionType: 'featuredProducts',
    label: 'Produits — grille 2 colonnes',
    thumbnail: '/section-variants/products-grid-2.svg',
    props: {
      title: 'Produits en vedette',
      columns: '2',
      subtitle: 'Idéal pour promos et offres limitées.',
    },
  },
  {
    id: 'featuredProducts-surface',
    sectionType: 'featuredProducts',
    label: 'Produits — fond surface',
    thumbnail: '/section-variants/products-surface.svg',
    props: {
      appearanceBackground: 'theme:surface',
      title: 'Catalogue',
      columns: '4',
    },
  },
  {
    id: 'featuredProducts-promo',
    sectionType: 'featuredProducts',
    label: 'Produits — promo',
    thumbnail: '/section-variants/products-promo.svg',
    props: {
      title: '🔥 Offres du moment',
      subtitle: 'Quantités limitées — commandez vite.',
      columns: '2',
      showBadge: true,
    },
  },
  // ——— comparisonTable ———
  {
    id: 'comparisonTable-cod',
    sectionType: 'comparisonTable',
    label: 'Comparatif — avantages COD',
    thumbnail: '/section-variants/comparison-cod.svg',
  },
  {
    id: 'comparisonTable-extended',
    sectionType: 'comparisonTable',
    label: 'Comparatif — étendu',
    thumbnail: '/section-variants/comparison-extended.svg',
    props: {
      rows: [
        { feature: 'Paiement à la livraison', us: true, them: false },
        { feature: 'Livraison 24–48h', us: true, them: false },
        { feature: 'Support FR / AR', us: true, them: false },
        { feature: 'Retours simples', us: true, them: false },
        { feature: 'Garantie satisfait', us: true, them: false },
        { feature: 'Prix transparents', us: true, them: false },
      ],
    },
  },
  {
    id: 'comparisonTable-surface',
    sectionType: 'comparisonTable',
    label: 'Comparatif — fond surface',
    thumbnail: '/section-variants/comparison-surface.svg',
    props: { appearanceBackground: 'theme:surface' },
  },
  // ——— testimonials ———
  {
    id: 'testimonials-three-columns',
    sectionType: 'testimonials',
    label: 'Témoignages — 3 colonnes',
    thumbnail: '/section-variants/testimonials-3.svg',
    blocks: [
      { id: 'v-t1', type: 'testimonialItem' },
      {
        id: 'v-t2',
        type: 'testimonialItem',
        props: { quote: 'Produits de qualité, livraison à Tunis en 24h.', author: 'Leila M.', role: 'Tunis' },
      },
    ],
  },
  {
    id: 'testimonials-two-columns',
    sectionType: 'testimonials',
    label: 'Témoignages — 2 colonnes',
    thumbnail: '/section-variants/testimonials-2.svg',
    props: { columns: '2' },
    blocks: [
      { id: 'v-t1', type: 'testimonialItem' },
      { id: 'v-t2', type: 'testimonialItem', props: { author: 'Karim B.', role: 'Sfax' } },
    ],
  },
  {
    id: 'testimonials-aggregate',
    sectionType: 'testimonials',
    label: 'Témoignages — note agrégée',
    thumbnail: '/section-variants/testimonials-score.svg',
    props: {
      showAggregate: true,
      aggregateScore: 4.9,
      reviewCount: '3 200+',
      title: 'Ils nous font confiance',
    },
    blocks: [{ id: 'v-t1', type: 'testimonialItem' }],
  },
  {
    id: 'testimonials-surface',
    sectionType: 'testimonials',
    label: 'Témoignages — fond surface',
    thumbnail: '/section-variants/testimonials-surface.svg',
    props: { appearanceBackground: 'theme:surface' },
    blocks: [{ id: 'v-t1', type: 'testimonialItem' }],
  },
  // ——— faq ———
  {
    id: 'faq-standard',
    sectionType: 'faq',
    label: 'FAQ — classique',
    thumbnail: '/section-variants/faq-standard.svg',
  },
  {
    id: 'faq-extended',
    sectionType: 'faq',
    label: 'FAQ — complète',
    thumbnail: '/section-variants/faq-extended.svg',
    props: {
      items: [
        {
          question: 'Comment payer ma commande ?',
          answer: 'Vous payez le livreur en espèces à la réception.',
        },
        {
          question: 'Quels sont les délais de livraison ?',
          answer: '24 à 48h Grand Tunis, 2 à 4 jours ailleurs.',
        },
        {
          question: 'Puis-je annuler ma commande ?',
          answer: 'Oui, avant expédition sans frais.',
        },
        {
          question: 'Livrez-vous partout en Tunisie ?',
          answer: 'Oui, toutes les régions.',
        },
        {
          question: 'Comment suivre ma commande ?',
          answer: 'Notre équipe vous appelle pour confirmer.',
        },
      ],
    },
  },
  {
    id: 'faq-compact',
    sectionType: 'faq',
    label: 'FAQ — compacte',
    thumbnail: '/section-variants/faq-compact.svg',
    props: {
      title: 'Questions fréquentes',
      subtitle: '',
      layoutPaddingTop: 32,
      layoutPaddingBottom: 32,
      items: [
        { question: 'Paiement COD ?', answer: 'Oui, à la livraison uniquement.' },
        { question: 'Délais ?', answer: '24–72h selon la région.' },
      ],
    },
  },
  {
    id: 'faq-surface',
    sectionType: 'faq',
    label: 'FAQ — fond surface',
    thumbnail: '/section-variants/faq-surface.svg',
    props: { appearanceBackground: 'theme:surface' },
  },
]

const exported = VARIANT_DEFS.map(exportVariant)

const outPath = join(
  __dirname,
  '../../backend/src/storefront-catalog/section-variants/builtin-variants.json',
)
mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, JSON.stringify(exported, null, 2))
console.log(`Wrote ${outPath} (${exported.length} variants)`)
