import type { Theme } from '@/types'

import { fontStackById } from './fonts'

export function isThemeToken(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('theme:')
}

const COLOR_TOKEN_MAP: Record<string, keyof Theme['colors']> = {
  'theme:primary': 'primary',
  'theme:secondary': 'secondary',
  'theme:background': 'background',
  'theme:surface': 'surface',
  'theme:text': 'text',
  'theme:textMuted': 'textMuted',
  'theme:border': 'border',
  'theme:success': 'success',
}

/** Résout une valeur littérale ou theme:* en valeur CSS finale. */
export function resolve(value: unknown, theme: Theme): string {
  if (value == null || value === '' || value === 'theme:inherit') return ''

  const raw = String(value)

  if (raw.startsWith('theme:colors.')) {
    const key = raw.replace('theme:colors.', '') as keyof Theme['colors']
    return theme.colors[key] ?? ''
  }

  const colorKey = COLOR_TOKEN_MAP[raw]
  if (colorKey) return theme.colors[colorKey]

  if (raw === 'theme:radius') return `${theme.radius}px`
  if (raw === 'theme:spacing') return spacingPadding(theme.spacing)

  if (raw === 'theme:fontHeading') return fontStackById(theme.fonts.heading)
  if (raw === 'theme:fontBody') return fontStackById(theme.fonts.body)

  return raw
}

export function resolveColor(value: unknown, theme: Theme, fallbackToken: string): string {
  const v = value == null || value === '' ? fallbackToken : value
  const resolved = resolve(v, theme)
  return resolved || resolve(fallbackToken, theme)
}

export function spacingPadding(scale: Theme['spacing']): string {
  switch (scale) {
    case 'tight':
      return '2.5rem 1.25rem'
    case 'roomy':
      return '4rem 2rem'
    default:
      return '3rem 1.5rem'
  }
}

export function resolveSpacing(value: unknown, theme: Theme): string {
  if (value == null || value === '' || value === 'theme:spacing') {
    return spacingPadding(theme.spacing)
  }
  const raw = String(value)
  if (raw === 'tight') return '2.5rem 1.25rem'
  if (raw === 'roomy') return '4rem 2rem'
  if (raw === 'normal') return '3rem 1.5rem'
  return raw
}

export type AlignValue = 'left' | 'center' | 'right'

export function resolveAlign(value: unknown): AlignValue | undefined {
  if (value == null || value === '' || value === 'theme:inherit') return undefined
  const raw = String(value)
  if (raw === 'left' || raw === 'center' || raw === 'right') return raw
  return undefined
}

export const THEME_COLOR_PRESETS = [
  { label: 'Primaire', value: 'theme:primary' },
  { label: 'Secondaire', value: 'theme:secondary' },
  { label: 'Fond', value: 'theme:background' },
  { label: 'Surface', value: 'theme:surface' },
  { label: 'Texte', value: 'theme:text' },
  { label: 'Texte atténué', value: 'theme:textMuted' },
  { label: 'Bordure', value: 'theme:border' },
  { label: 'Succès', value: 'theme:success' },
] as const
