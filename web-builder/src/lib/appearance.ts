import {
  IMAGE_LAYOUT_FIELDS,
  LAYOUT_DEFAULTS,
  LAYOUT_FIELDS,
} from '@/lib/layout'
import type { FieldSchema } from '@/types'

/** Valeurs par défaut — héritent du thème global, jamais de littéral en dur. */
export const APPEARANCE_DEFAULTS: Record<string, string> = {
  appearanceBackground: 'theme:background',
  appearanceText: 'theme:text',
  appearancePadding: 'theme:spacing',
  appearanceAlign: 'theme:inherit',
}

/** Sections/blocs pleine largeur — pas de largeur max ni padding section. */
export const APPEARANCE_FIELDS_BAR: FieldSchema[] = [
  {
    group: 'appearance',
    type: 'color',
    key: 'appearanceBackground',
    label: 'Fond',
    themeToken: true,
    defaultToken: 'theme:background',
  },
  {
    group: 'appearance',
    type: 'color',
    key: 'appearanceText',
    label: 'Texte',
    themeToken: true,
    defaultToken: 'theme:text',
  },
  {
    group: 'appearance',
    type: 'align',
    key: 'appearanceAlign',
    label: 'Alignement',
    defaultToken: 'theme:inherit',
  },
]

export const APPEARANCE_FIELDS: FieldSchema[] = [
  {
    group: 'appearance',
    type: 'color',
    key: 'appearanceBackground',
    label: 'Fond',
    themeToken: true,
    defaultToken: 'theme:background',
  },
  {
    group: 'appearance',
    type: 'color',
    key: 'appearanceText',
    label: 'Texte',
    themeToken: true,
    defaultToken: 'theme:text',
  },
  {
    group: 'appearance',
    type: 'spacing',
    key: 'appearancePadding',
    label: 'Espacement',
    defaultToken: 'theme:spacing',
  },
  {
    group: 'appearance',
    type: 'align',
    key: 'appearanceAlign',
    label: 'Alignement',
    defaultToken: 'theme:inherit',
  },
]

export function withAppearanceDefaults(
  defaults: Record<string, unknown>,
): Record<string, unknown> {
  return { ...APPEARANCE_DEFAULTS, ...LAYOUT_DEFAULTS, ...defaults }
}

/** Apparence + mise en page (+ layout image optionnel) pour l’inspecteur section. */
export function sectionAppearanceFields(imageLayout = false): FieldSchema[] {
  return [
    ...APPEARANCE_FIELDS,
    ...LAYOUT_FIELDS,
    ...(imageLayout ? IMAGE_LAYOUT_FIELDS : []),
  ]
}

/** Apparence réduite (barres) + mise en page section. */
export const SECTION_APPEARANCE_BAR_FIELDS: FieldSchema[] = [
  ...APPEARANCE_FIELDS_BAR,
  ...LAYOUT_FIELDS,
]
