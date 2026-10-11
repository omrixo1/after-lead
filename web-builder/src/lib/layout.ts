import type { FieldSchema } from '@/types'

/** Valeurs par défaut des primitives de mise en page (réutilisées par toutes les sections). */
export const LAYOUT_DEFAULTS: Record<string, string | number | boolean> = {
  layoutWidth: 'boxed',
  sectionAnchorId: '',
  layoutContentAlign: 'theme:inherit',
}

export const IMAGE_LAYOUT_DEFAULTS: Record<string, string | boolean> = {
  imagePosition: 'left',
  mobileImageFirst: false,
  layoutVerticalAlign: 'center',
}

export const LAYOUT_FIELDS: FieldSchema[] = [
  {
    group: 'layout',
    type: 'slider',
    key: 'layoutPaddingTop',
    label: 'Marge haute',
    min: 0,
    max: 160,
    step: 4,
    unit: 'px',
  },
  {
    group: 'layout',
    type: 'slider',
    key: 'layoutPaddingBottom',
    label: 'Marge basse',
    min: 0,
    max: 160,
    step: 4,
    unit: 'px',
  },
  {
    group: 'layout',
    type: 'select',
    key: 'layoutWidth',
    label: 'Largeur',
    options: [
      { label: 'Encadré', value: 'boxed' },
      { label: 'Pleine largeur', value: 'full' },
    ],
  },
  {
    group: 'layout',
    type: 'text',
    key: 'sectionAnchorId',
    label: 'Ancre (ID)',
    placeholder: 'ex. produits',
    textStyle: false,
  },
  {
    group: 'layout',
    type: 'align',
    key: 'layoutContentAlign',
    label: 'Alignement contenu',
    defaultToken: 'theme:inherit',
  },
]

/** Sections avec image (image + texte, etc.) — champs layout partagés. */
export const IMAGE_LAYOUT_FIELDS: FieldSchema[] = [
  {
    group: 'layout',
    type: 'select',
    key: 'imagePosition',
    label: 'Position image',
    options: [
      { label: 'Gauche', value: 'left' },
      { label: 'Droite', value: 'right' },
    ],
  },
  {
    group: 'layout',
    type: 'toggle',
    key: 'mobileImageFirst',
    label: 'Image en premier sur mobile',
  },
  {
    group: 'layout',
    type: 'select',
    key: 'layoutVerticalAlign',
    label: 'Alignement vertical',
    options: [
      { label: 'Haut', value: 'top' },
      { label: 'Centre', value: 'center' },
      { label: 'Bas', value: 'bottom' },
    ],
  },
]
