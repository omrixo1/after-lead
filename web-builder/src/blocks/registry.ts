import type { ComponentType } from 'react'
import type { LucideIcon } from 'lucide-react'
import { MessageSquareQuote, MousePointerClick, Presentation } from 'lucide-react'

import { APPEARANCE_FIELDS, APPEARANCE_FIELDS_BAR, withAppearanceDefaults } from '@/lib/appearance'
import type { BlockComponentProps, FieldSchema } from '@/types'

import { ButtonBlock } from './Button'
import { SlideBlock } from './Slide'
import { TestimonialItemBlock } from './TestimonialItem'
import { TextItemBlock } from './TextItem'

export type BlockRegistryEntry = {
  label: string
  icon: LucideIcon
  fields: FieldSchema[]
  appearanceFields?: FieldSchema[]
  defaults: Record<string, unknown>
  Component: ComponentType<BlockComponentProps>
}

export const BLOCK_REGISTRY = {
  slide: {
    label: 'Diapositive',
    icon: Presentation,
    fields: [
      { type: 'text', key: 'eyebrow', label: 'Accroche', placeholder: 'Livraison en Tunisie' },
      { type: 'text', key: 'heading', label: 'Titre' },
      { type: 'textarea', key: 'sub', label: 'Sous-titre' },
      { type: 'text', key: 'ctaLabel', label: 'Bouton' },
      { type: 'image', key: 'backgroundImage', label: 'Image de fond' },
    ],
    appearanceFields: APPEARANCE_FIELDS_BAR,
    defaults: withAppearanceDefaults({
      eyebrow: 'Livraison partout en Tunisie',
      heading: 'Découvrez nos offres du moment',
      sub: 'Commandez en ligne et payez à la livraison.',
      ctaLabel: 'Voir les produits',
      backgroundImage: '',
      appearanceBackground: 'theme:primary',
      appearanceText: 'theme:background',
    }),
    Component: SlideBlock,
  },
  textItem: {
    label: 'Bloc texte',
    icon: MessageSquareQuote,
    fields: [
      { type: 'text', key: 'heading', label: 'Titre' },
      { type: 'textarea', key: 'body', label: 'Contenu' },
    ],
    appearanceFields: APPEARANCE_FIELDS,
    defaults: withAppearanceDefaults({
      heading: 'Pourquoi nous choisir ?',
      body: 'Livraison rapide, service client réactif et paiement à la livraison.',
    }),
    Component: TextItemBlock,
  },
  testimonialItem: {
    label: 'Témoignage',
    icon: MessageSquareQuote,
    fields: [],
    appearanceFields: APPEARANCE_FIELDS_BAR,
    defaults: withAppearanceDefaults({
      quote: 'Livraison rapide et équipe très professionnelle.',
      author: 'Sami K.',
      role: 'Sfax',
      showStars: true,
      showAvatar: true,
      rating: 5,
      appearanceBackground: 'theme:surface',
    }),
    Component: TestimonialItemBlock,
  },
  button: {
    label: 'Bouton',
    icon: MousePointerClick,
    fields: [
      { type: 'text', key: 'label', label: 'Libellé' },
      { type: 'text', key: 'url', label: 'Lien', placeholder: '#' },
      {
        type: 'select',
        key: 'variant',
        label: 'Style',
        options: [
          { label: 'Principal', value: 'primary' },
          { label: 'Contour', value: 'outline' },
        ],
      },
    ],
    appearanceFields: APPEARANCE_FIELDS,
    defaults: withAppearanceDefaults({ label: 'Découvrir', url: '#', variant: 'primary' }),
    Component: ButtonBlock,
  },
} as const satisfies Record<string, BlockRegistryEntry>

export type BlockType = keyof typeof BLOCK_REGISTRY

export function getBlockEntry(type: string) {
  return BLOCK_REGISTRY[type as BlockType]
}
