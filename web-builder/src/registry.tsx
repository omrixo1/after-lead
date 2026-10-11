import type { ComponentType } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  CreditCard,
  HelpCircle,
  ImageIcon,
  Mail,
  Package,
  PanelBottom,
  PanelTop,
  Quote,
  Shield,
  Sparkles,
  Table2,
  Type,
} from 'lucide-react'

import { sectionAppearanceFields, withAppearanceDefaults } from '@/lib/appearance'
import { IMAGE_LAYOUT_DEFAULTS } from '@/lib/layout'
import { TRUST_ICON_OPTIONS } from '@/lib/trust-icons'
import { DEFAULT_PRODUCT_QUERY } from '@/products/defaults'
import type { FieldSchema, SectionComponentProps } from '@/types'

import { CodOrderFormSection } from '@/sections/CodOrderForm'
import { ComparisonTableSection } from '@/sections/ComparisonTable'
import { FaqSection } from '@/sections/Faq'
import { FeaturedProductsSection } from '@/sections/FeaturedProducts'
import { FooterSection } from '@/sections/Footer'
import { HeaderSection } from '@/sections/Header'
import { ImageWithTextSection } from '@/sections/ImageWithText'
import { NewsletterSection } from '@/sections/Newsletter'
import { RichHeroSection } from '@/sections/RichHero'
import { RichTextSection } from '@/sections/RichText'
import { TestimonialsSection } from '@/sections/Testimonials'
import { TrustBarSection } from '@/sections/TrustBar'

export { BLOCK_REGISTRY, type BlockType } from '@/blocks/registry'

export type SectionRegistryEntry = {
  label: string
  icon: LucideIcon
  fields: FieldSchema[]
  appearanceFields?: FieldSchema[]
  defaults: Record<string, unknown>
  allowedBlocks: string[]
  fixed?: boolean
  Component: ComponentType<SectionComponentProps>
}

export const SECTION_REGISTRY = {
  header: {
    label: 'En-tête',
    icon: PanelTop,
    fixed: true,
    allowedBlocks: [],
    fields: [
      {
        type: 'image',
        key: 'logoUrl',
        label: 'Logo',
        accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
      },
      {
        type: 'slider',
        key: 'logoHeight',
        label: 'Hauteur du logo',
        min: 24,
        max: 56,
        step: 1,
        unit: 'px',
      },
      { type: 'toggle', key: 'showName', label: 'Afficher le nom' },
      { type: 'text', key: 'storeName', label: 'Nom de la boutique' },
      {
        type: 'select',
        key: 'layout',
        label: 'Disposition',
        options: [
          { label: 'Logo à gauche', value: 'logo-left' },
          { label: 'Logo centré', value: 'logo-center' },
          { label: 'Logo gauche · nav droite', value: 'logo-left-nav-right' },
        ],
      },
      { type: 'toggle', key: 'showCart', label: 'Afficher l’icône panier' },
      { type: 'toggle', key: 'sticky', label: 'Fixer en haut au défilement' },
      {
        type: 'select',
        key: 'density',
        label: 'Densité',
        options: [
          { label: 'Compact (~56px)', value: 'compact' },
          { label: 'Normal (~68px)', value: 'normal' },
          { label: 'Confortable (~84px)', value: 'comfortable' },
        ],
      },
    ],
    appearanceFields: sectionAppearanceFields(),
    defaults: withAppearanceDefaults({
      logoUrl: '',
      logoHeight: 36,
      showName: true,
      storeName: 'Ma Boutique Tunisienne',
      layout: 'logo-left-nav-right',
      navItems: [
        { label: 'Accueil', linkType: 'page', pageRef: 'home' },
        { label: 'Produits', linkType: 'page', pageRef: 'collection' },
      ],
      showCart: true,
      cartIcon: 'shopping-bag',
      sticky: true,
      density: 'normal',
      appearanceBackground: 'theme:surface',
      appearanceText: 'theme:text',
    }),
    Component: HeaderSection,
  },
  richHero: {
    label: 'Hero landing',
    icon: Sparkles,
    allowedBlocks: [],
    fields: [
      {
        type: 'text',
        key: 'eyebrow',
        label: 'Accroche',
        placeholder: 'Livraison 24–48h',
      },
      { type: 'text', key: 'heading', label: 'Titre principal' },
      {
        type: 'text',
        key: 'highlightPhrase',
        label: 'Mots à mettre en avant',
        placeholder: 'paiement à la livraison',
      },
      {
        type: 'list',
        key: 'bullets',
        label: 'Points forts',
        itemLabel: 'Point',
        subfields: [{ type: 'text', key: 'text', label: 'Texte' }],
      },
      { type: 'toggle', key: 'showBullets', label: 'Afficher les points forts' },
      { type: 'text', key: 'ctaLabel', label: 'Bouton CTA' },
      { type: 'text', key: 'ctaUrl', label: 'Lien CTA', placeholder: '#commander' },
      { type: 'image', key: 'imageUrl', label: 'Image latérale' },
    ],
    appearanceFields: sectionAppearanceFields(true),
    defaults: withAppearanceDefaults({
      eyebrow: 'Paiement à la livraison · Tunisie',
      heading: 'Commandez en ligne, payez à la réception',
      highlightPhrase: 'payez à la réception',
      showBullets: true,
      bullets: [
        { text: 'Livraison rapide partout en Tunisie' },
        { text: 'Pas de paiement en ligne — zéro risque' },
        { text: 'Service client 7j/7' },
      ],
      ctaLabel: 'Commander maintenant',
      ctaUrl: '#commander',
      imageUrl: '',
      ...IMAGE_LAYOUT_DEFAULTS,
    }),
    Component: RichHeroSection,
  },
  trustBar: {
    label: 'Barre de confiance',
    icon: Shield,
    allowedBlocks: [],
    fields: [
      {
        type: 'list',
        key: 'items',
        label: 'Éléments',
        itemLabel: 'Élément',
        subfields: [
          {
            type: 'select',
            key: 'icon',
            label: 'Icône',
            options: TRUST_ICON_OPTIONS.map((o) => ({ label: o.label, value: o.value })),
          },
          { type: 'text', key: 'label', label: 'Libellé' },
        ],
      },
    ],
    appearanceFields: sectionAppearanceFields(),
    defaults: withAppearanceDefaults({
      items: [
        { icon: 'truck', label: 'Livraison rapide' },
        { icon: 'card', label: 'Paiement à la livraison' },
        { icon: 'shield', label: 'Produits authentiques' },
        { icon: 'clock', label: 'Support réactif' },
      ],
      layoutPaddingTop: 24,
      layoutPaddingBottom: 24,
    }),
    Component: TrustBarSection,
  },
  featuredProducts: {
    label: 'Produits vedettes',
    icon: Package,
    allowedBlocks: [],
    fields: [
      { type: 'text', key: 'title', label: 'Titre' },
      { type: 'textarea', key: 'subtitle', label: 'Sous-titre' },
      { type: 'productSource', key: 'productQuery', label: 'Produits' },
      {
        type: 'select',
        key: 'columns',
        label: 'Colonnes',
        options: [
          { label: '2', value: '2' },
          { label: '3', value: '3' },
          { label: '4', value: '4' },
        ],
      },
      { type: 'toggle', key: 'showPrice', label: 'Afficher le prix' },
      { type: 'toggle', key: 'showBadge', label: 'Afficher les badges promo' },
      { type: 'toggle', key: 'showQuantity', label: 'Sélecteur de quantité' },
      { type: 'text', key: 'ctaLabel', label: 'Libellé du bouton', placeholder: 'Commander' },
      {
        type: 'text',
        key: 'productTitle',
        label: 'Titres produit — style',
        placeholder: 'Le texte vient du catalogue',
      },
      {
        type: 'text',
        key: 'productBadge',
        label: 'Badge promo — style',
        placeholder: 'Généré automatiquement',
      },
    ],
    appearanceFields: sectionAppearanceFields(),
    defaults: withAppearanceDefaults({
      title: 'Nos best-sellers',
      subtitle: 'Des produits sélectionnés pour vous.',
      productQuery: { ...DEFAULT_PRODUCT_QUERY },
      columns: '3',
      showPrice: true,
      showBadge: true,
      showQuantity: true,
      ctaLabel: 'Commander',
    }),
    Component: FeaturedProductsSection,
  },
  richText: {
    label: 'Texte riche',
    icon: Type,
    allowedBlocks: ['textItem'],
    fields: [{ type: 'text', key: 'title', label: 'Titre de section (optionnel)' }],
    appearanceFields: sectionAppearanceFields(),
    defaults: withAppearanceDefaults({ title: '' }),
    Component: RichTextSection,
  },
  imageWithText: {
    label: 'Image + texte',
    icon: ImageIcon,
    allowedBlocks: ['textItem', 'button'],
    fields: [{ type: 'image', key: 'imageUrl', label: 'Image' }],
    appearanceFields: sectionAppearanceFields(true),
    defaults: withAppearanceDefaults({
      imageUrl: '',
      ...IMAGE_LAYOUT_DEFAULTS,
    }),
    Component: ImageWithTextSection,
  },
  codOrderForm: {
    label: 'Formulaire COD',
    icon: CreditCard,
    allowedBlocks: [],
    fields: [],
    appearanceFields: sectionAppearanceFields(),
    defaults: withAppearanceDefaults({
      title: 'Commander en paiement à la livraison',
      subtitle: 'Remplissez vos coordonnées — confirmation par téléphone.',
      cta: 'Confirmer ma commande',
      note: 'Vous payez le livreur à la réception — pas de paiement en ligne.',
      formFields: ['fullName', 'phone', 'address', 'city'],
      productQuery: { source: 'manual', productIds: [], limit: 1 },
    }),
    Component: CodOrderFormSection,
  },
  testimonials: {
    label: 'Témoignages',
    icon: Quote,
    allowedBlocks: ['testimonialItem'],
    fields: [],
    appearanceFields: sectionAppearanceFields(),
    defaults: withAppearanceDefaults({
      title: 'Ce que disent nos clients',
      subtitle: 'Des avis authentiques de nos clients en Tunisie.',
      columns: '3',
      showAggregate: true,
      aggregateScore: 4.9,
      reviewCount: '2 400+',
    }),
    Component: TestimonialsSection,
  },
  comparisonTable: {
    label: 'Tableau comparatif',
    icon: Table2,
    allowedBlocks: [],
    fields: [
      { type: 'text', key: 'title', label: 'Titre' },
      { type: 'text', key: 'criteriaLabel', label: 'En-tête colonne critères' },
      { type: 'text', key: 'ourLabel', label: 'Colonne « nous »' },
      { type: 'text', key: 'theirLabel', label: 'Colonne « autres »' },
      {
        type: 'list',
        key: 'rows',
        label: 'Lignes',
        itemLabel: 'Critère',
        subfields: [
          { type: 'text', key: 'feature', label: 'Critère' },
          { type: 'toggle', key: 'us', label: 'Nous : oui' },
          { type: 'toggle', key: 'them', label: 'Autres : oui' },
        ],
      },
    ],
    appearanceFields: sectionAppearanceFields(),
    defaults: withAppearanceDefaults({
      title: 'Pourquoi commander chez nous ?',
      criteriaLabel: 'Critère',
      ourLabel: 'Nous',
      theirLabel: 'Autres sites',
      rows: [
        { feature: 'Paiement à la livraison', us: true, them: false },
        { feature: 'Livraison 24–48h', us: true, them: false },
        { feature: 'Support en arabe / français', us: true, them: false },
        { feature: 'Retours simples', us: true, them: false },
      ],
    }),
    Component: ComparisonTableSection,
  },
  faq: {
    label: 'FAQ',
    icon: HelpCircle,
    allowedBlocks: [],
    fields: [
      { type: 'text', key: 'title', label: 'Titre' },
      { type: 'textarea', key: 'subtitle', label: 'Sous-titre' },
      {
        type: 'list',
        key: 'items',
        label: 'Questions',
        itemLabel: 'Question',
        subfields: [
          { type: 'text', key: 'question', label: 'Question' },
          { type: 'textarea', key: 'answer', label: 'Réponse' },
        ],
      },
    ],
    appearanceFields: sectionAppearanceFields(),
    defaults: withAppearanceDefaults({
      title: 'Questions fréquentes',
      subtitle: 'Tout ce qu’il faut savoir avant de commander.',
      items: [
        {
          question: 'Comment payer ma commande ?',
          answer: 'Vous payez le livreur en espèces à la réception. Aucun paiement en ligne.',
        },
        {
          question: 'Quels sont les délais de livraison ?',
          answer: '24 à 48h pour le Grand Tunis, 2 à 4 jours pour le reste du pays.',
        },
        {
          question: 'Puis-je annuler ma commande ?',
          answer: 'Oui, contactez-nous avant l’expédition pour annuler sans frais.',
        },
      ],
    }),
    Component: FaqSection,
  },
  newsletter: {
    label: 'Newsletter',
    icon: Mail,
    allowedBlocks: [],
    fields: [],
    appearanceFields: sectionAppearanceFields(),
    defaults: withAppearanceDefaults({
      title: 'Restez informé',
      subtitle: 'Recevez nos offres et nouveautés par e-mail.',
      buttonLabel: "S'inscrire",
      emailPlaceholder: 'Votre e-mail',
      layout: 'inline',
      style: 'banner',
      showIcon: true,
      showPrivacyNote: true,
      privacyNote: 'Pas de spam — désinscription en un clic.',
      appearanceBackground: 'theme:primary',
      appearanceText: 'theme:background',
    }),
    Component: NewsletterSection,
  },
  footer: {
    label: 'Pied de page',
    icon: PanelBottom,
    fixed: true,
    allowedBlocks: ['textItem', 'button'],
    fields: [
      { type: 'text', key: 'copyright', label: 'Copyright' },
      { type: 'toggle', key: 'showSocial', label: 'Afficher réseaux sociaux' },
      { type: 'text', key: 'socialLabel', label: 'Texte réseaux sociaux' },
    ],
    appearanceFields: sectionAppearanceFields(),
    defaults: withAppearanceDefaults({
      copyright: '© 2026 Ma Boutique · Tous droits réservés',
      showSocial: true,
      socialLabel: 'Facebook · Instagram · WhatsApp',
      appearanceBackground: 'theme:secondary',
      appearanceText: 'theme:background',
      appearancePadding: 'tight',
    }),
    Component: FooterSection,
  },
} as const satisfies Record<string, SectionRegistryEntry>

export type SectionType = keyof typeof SECTION_REGISTRY
