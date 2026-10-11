import type { CSSProperties } from 'react'

import { str } from '@/lib/props'
import { resolveColor } from '@/theme/resolve'
import type { FieldSchema, Theme } from '@/types'

/** Champs texte non affichés — pas de style individuel. */
const NON_STYLEABLE_TEXT_KEYS = new Set([
  'ctaUrl',
  'url',
  'sectionAnchorId',
  'productQuery',
])

export const TEXT_SIZE_OPTIONS = [
  { label: 'Hériter', value: '' },
  { label: 'Très petit (12px)', value: '0.75rem' },
  { label: 'Petit (14px)', value: '0.875rem' },
  { label: 'Normal (16px)', value: '1rem' },
  { label: 'Grand (18px)', value: '1.125rem' },
  { label: 'XL (20px)', value: '1.25rem' },
  { label: '2XL (24px)', value: '1.5rem' },
  { label: '3XL (30px)', value: '1.875rem' },
  { label: '4XL (36px)', value: '2.25rem' },
  { label: '5XL (48px)', value: '3rem' },
] as const

export const TEXT_WEIGHT_OPTIONS = [
  { label: 'Hériter', value: '' },
  { label: 'Normal', value: '400' },
  { label: 'Moyen', value: '500' },
  { label: 'Semi-gras', value: '600' },
  { label: 'Gras', value: '700' },
] as const

export function isStyleableTextKey(key: string): boolean {
  return !NON_STYLEABLE_TEXT_KEYS.has(key)
}

export function isStyleableTextField(field: FieldSchema): boolean {
  if (field.type !== 'text' && field.type !== 'textarea') return false
  if (field.textStyle === false) return false
  return isStyleableTextKey(field.key)
}

export function textStylePrefix(fieldKey: string, listKey?: string): string {
  if (listKey) {
    return `${listKey}${fieldKey.charAt(0).toUpperCase()}${fieldKey.slice(1)}`
  }
  return fieldKey
}

export function textStyleColorKey(prefix: string): string {
  return `${prefix}StyleColor`
}

export function textStyleSizeKey(prefix: string): string {
  return `${prefix}StyleSize`
}

export function textStyleWeightKey(prefix: string): string {
  return `${prefix}StyleWeight`
}

export function resolveTextInlineStyle(
  prefix: string,
  props: Record<string, unknown>,
  theme: Theme,
): CSSProperties {
  const color = str(props[textStyleColorKey(prefix)])
  const size = str(props[textStyleSizeKey(prefix)])
  const weight = str(props[textStyleWeightKey(prefix)])
  const style: CSSProperties = {}
  if (color) style.color = resolveColor(color, theme, 'theme:text')
  if (size) style.fontSize = size
  if (weight) style.fontWeight = Number(weight)
  return style
}
