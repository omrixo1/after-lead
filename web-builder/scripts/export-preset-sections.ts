/**
 * Exporte les sections preset au format exact du builder ({ id, type, props, blocks }).
 * Usage: npx tsx scripts/export-preset-sections.ts [preset-id] [systemKey]
 */
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

;(import.meta as { env?: Record<string, string> }).env = {
  VITE_DASHBOARD_API_URL: 'http://localhost:5001',
  ...(import.meta as { env?: Record<string, string> }).env,
}

const { buildSection } = await import('../src/lib/section-factory.ts')

const __dirname = dirname(fileURLToPath(import.meta.url))

type SystemKey = 'home' | 'product' | 'cart' | 'collection'

type PresetPage = {
  systemKey: SystemKey
  sections: ReturnType<typeof buildSection>[]
}

function header(id: string, props?: Record<string, unknown>) {
  return buildSection('header', id, { props })
}

function footer(id: string, props?: Record<string, unknown>) {
  return buildSection('footer', id, { props })
}

function testimonialBlocks(prefix: string) {
  return [
    {
      id: `${prefix}-t1`,
      type: 'testimonialItem' as const,
      props: {
        quote: 'Livraison rapide et produit conforme — je recommande.',
        author: 'Amira S.',
        role: 'Tunis',
      },
    },
    {
      id: `${prefix}-t2`,
      type: 'testimonialItem' as const,
      props: {
        quote: 'Commande COD simple, le livreur a appelé avant de passer.',
        author: 'Karim B.',
        role: 'Sfax',
      },
    },
  ]
}

const PRESET_PAGES: Record<string, PresetPage[]> = {
  'cod-boutique': [
    {
      systemKey: 'home',
      sections: [
        header('cb-hdr'),
        buildSection('richHero', 'cb-hero', {
          props: {
            eyebrow: 'Livraison partout en Tunisie',
            heading: 'Commandez en ligne, payez à la réception',
            highlightPhrase: 'payez à la réception',
            ctaLabel: 'Voir les produits',
            ctaUrl: '#produits',
          },
        }),
        buildSection('trustBar', 'cb-trust'),
        buildSection('featuredProducts', 'cb-products', {
          props: {
            title: 'Nos produits',
            subtitle: 'Paiement à la livraison partout en Tunisie.',
            productQuery: { source: 'manual', productIds: [], limit: 6 },
            columns: '3',
          },
        }),
        buildSection('comparisonTable', 'cb-compare'),
        buildSection('testimonials', 'cb-testimonials', {
          blocks: testimonialBlocks('cb-testimonials'),
        }),
        buildSection('faq', 'cb-faq'),
        footer('cb-ftr', {
          copyright: '© Ma boutique',
          showSocial: true,
        }),
      ],
    },
    {
      systemKey: 'product',
      sections: [
        header('cb-p-hdr'),
        buildSection('imageWithText', 'cb-p-img', {
          props: { imagePosition: 'left' },
          blocks: [
            {
              id: 'cb-p-txt',
              type: 'textItem',
              props: {
                heading: 'Fiche produit',
                body: 'Ajoutez vos images et description depuis le catalogue ERP.',
              },
            },
            { id: 'cb-p-btn', type: 'button', props: { label: 'Commander', url: '#commander' } },
          ],
        }),
        buildSection('codOrderForm', 'cb-p-cod'),
        footer('cb-p-ftr'),
      ],
    },
    {
      systemKey: 'cart',
      sections: [
        header('cb-c-hdr'),
        buildSection('richText', 'cb-c-txt', {
          blocks: [
            {
              id: 'cb-c-body',
              type: 'textItem',
              props: {
                heading: 'Votre panier',
                body: 'Finalisez la commande avec le formulaire COD sur la page produit.',
              },
            },
          ],
        }),
        footer('cb-c-ftr'),
      ],
    },
    {
      systemKey: 'collection',
      sections: [
        header('cb-col-hdr'),
        buildSection('featuredProducts', 'cb-col-products', {
          props: {
            title: 'Collection',
            subtitle: 'Tous les produits de cette collection.',
            productQuery: { source: 'manual', productIds: [], limit: 6 },
            columns: '3',
          },
        }),
        footer('cb-col-ftr'),
      ],
    },
  ],
  'cod-mono': [
    {
      systemKey: 'home',
      sections: [
        header('cm-hdr', { layout: 'logo-center' }),
        buildSection('richHero', 'cm-hero', {
          props: {
            eyebrow: 'Offre exclusive · Tunisie',
            heading: 'Une offre. Une commande. Livraison COD.',
            highlightPhrase: 'Livraison COD',
            ctaLabel: 'Commander maintenant',
            ctaUrl: '#commander',
            bullets: [
              { text: 'Paiement à la livraison' },
              { text: 'Livraison 24–72 h' },
              { text: 'Service client en arabe et français' },
            ],
          },
        }),
        buildSection('trustBar', 'cm-trust'),
        buildSection('comparisonTable', 'cm-compare'),
        buildSection('codOrderForm', 'cm-cod', {
          props: {
            title: 'Passez commande en 30 secondes',
            subtitle: 'Nom, téléphone et adresse — c’est tout.',
          },
        }),
        buildSection('testimonials', 'cm-testimonials', {
          blocks: testimonialBlocks('cm-testimonials'),
        }),
        buildSection('faq', 'cm-faq'),
        footer('cm-ftr'),
      ],
    },
    {
      systemKey: 'product',
      sections: [
        header('cm-p-hdr'),
        buildSection('codOrderForm', 'cm-p-cod'),
        footer('cm-p-ftr'),
      ],
    },
    {
      systemKey: 'cart',
      sections: [
        header('cm-c-hdr'),
        buildSection('richText', 'cm-c-txt', {
          blocks: [
            {
              id: 'cm-c-body',
              type: 'textItem',
              props: {
                heading: 'Panier',
                body: 'Retournez à l’accueil pour commander votre offre mono-produit.',
              },
            },
          ],
        }),
        footer('cm-c-ftr'),
      ],
    },
    {
      systemKey: 'collection',
      sections: [
        header('cm-col-hdr'),
        buildSection('featuredProducts', 'cm-col-products', {
          props: { title: 'Notre sélection', columns: '2' },
        }),
        footer('cm-col-ftr'),
      ],
    },
  ],
  'promo-flash': [
    {
      systemKey: 'home',
      sections: [
        header('pf-hdr'),
        buildSection('richHero', 'pf-hero', {
          props: {
            eyebrow: '🔥 Promo limitée',
            heading: 'Stock limité — profitez avant minuit',
            highlightPhrase: 'avant minuit',
            ctaLabel: 'J’en profite',
            ctaUrl: '#promo',
          },
        }),
        buildSection('trustBar', 'pf-trust'),
        buildSection('featuredProducts', 'pf-products', {
          props: {
            title: 'Produits en promo',
            subtitle: 'Prix barrés — quantités limitées.',
            columns: '2',
          },
        }),
        buildSection('comparisonTable', 'pf-compare'),
        buildSection('faq', 'pf-faq'),
        buildSection('newsletter', 'pf-newsletter', {
          props: {
            title: 'Offres exclusives',
            subtitle: 'Inscrivez-vous pour les promos flash.',
          },
        }),
        footer('pf-ftr'),
      ],
    },
    {
      systemKey: 'product',
      sections: [
        header('pf-p-hdr'),
        buildSection('richHero', 'pf-p-hero', {
          props: {
            eyebrow: 'Offre flash',
            heading: 'Commandez maintenant — livraison rapide',
            highlightPhrase: 'livraison rapide',
            showBullets: false,
            ctaLabel: 'Commander',
            ctaUrl: '#commander',
          },
        }),
        buildSection('codOrderForm', 'pf-p-cod'),
        footer('pf-p-ftr'),
      ],
    },
    {
      systemKey: 'cart',
      sections: [
        header('pf-c-hdr'),
        buildSection('richText', 'pf-c-txt', {
          blocks: [
            {
              id: 'pf-c-body',
              type: 'textItem',
              props: {
                heading: 'Ne tardez pas',
                body: 'Les promos flash se terminent vite — validez depuis la fiche produit.',
              },
            },
          ],
        }),
        footer('pf-c-ftr'),
      ],
    },
    {
      systemKey: 'collection',
      sections: [
        header('pf-col-hdr'),
        buildSection('featuredProducts', 'pf-col-products', {
          props: { title: 'Toute la promo', columns: '2' },
        }),
        footer('pf-col-ftr'),
      ],
    },
  ],
  'cosmetique-epure': [
    {
      systemKey: 'home',
      sections: [
        header('ce-hdr', { layout: 'logo-left-nav-right' }),
        buildSection('richHero', 'ce-hero', {
          props: {
            eyebrow: 'Soins & bien-être',
            heading: 'Beauté naturelle, livrée chez vous',
            highlightPhrase: 'livrée chez vous',
            ctaLabel: 'Découvrir',
            ctaUrl: '#soins',
          },
        }),
        buildSection('trustBar', 'ce-trust'),
        buildSection('featuredProducts', 'ce-products', {
          props: {
            title: 'Nos best-sellers',
            subtitle: 'Formules douces, adaptées au climat tunisien.',
            columns: '3',
          },
        }),
        buildSection('testimonials', 'ce-testimonials', {
          blocks: testimonialBlocks('ce-testimonials'),
        }),
        buildSection('faq', 'ce-faq'),
        buildSection('newsletter', 'ce-newsletter', {
          props: {
            title: 'Conseils beauté',
            subtitle: 'Recevez nos routines et offres douces par e-mail.',
          },
        }),
        footer('ce-ftr', { showSocial: true }),
      ],
    },
    {
      systemKey: 'product',
      sections: [
        header('ce-p-hdr'),
        buildSection('imageWithText', 'ce-p-img', {
          props: { imagePosition: 'left' },
          blocks: [
            {
              id: 'ce-p-txt',
              type: 'textItem',
              props: {
                heading: 'Ingrédients & bienfaits',
                body: 'Décrivez la composition et les résultats attendus.',
              },
            },
          ],
        }),
        buildSection('codOrderForm', 'ce-p-cod', {
          props: {
            title: 'Commander ce soin',
            subtitle: 'Livraison discrète à domicile.',
          },
        }),
        footer('ce-p-ftr'),
      ],
    },
    {
      systemKey: 'cart',
      sections: [
        header('ce-c-hdr'),
        buildSection('richText', 'ce-c-txt', {
          blocks: [
            {
              id: 'ce-c-body',
              type: 'textItem',
              props: {
                heading: 'Votre rituel beauté',
                body: 'Validez votre commande depuis la fiche produit.',
              },
            },
          ],
        }),
        footer('ce-c-ftr'),
      ],
    },
    {
      systemKey: 'collection',
      sections: [
        header('ce-col-hdr'),
        buildSection('featuredProducts', 'ce-col-products', {
          props: {
            title: 'La collection',
            subtitle: 'Soins visage, corps et cheveux.',
            columns: '3',
          },
        }),
        footer('ce-col-ftr'),
      ],
    },
  ],
}

const presetId = process.argv[2]
const systemKey = process.argv[3] as SystemKey | undefined

if (presetId && systemKey) {
  const page = PRESET_PAGES[presetId]?.find((p) => p.systemKey === systemKey)
  if (!page) {
    console.error(`Unknown preset/page: ${presetId} ${systemKey}`)
    process.exit(1)
  }
  console.log(JSON.stringify(page.sections, null, 2))
} else {
  const outPath = join(
    __dirname,
    '../../backend/src/websites/presets/section-data.json',
  )
  writeFileSync(outPath, JSON.stringify(PRESET_PAGES, null, 2))
  console.log(`Wrote ${outPath}`)
}
