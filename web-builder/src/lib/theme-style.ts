import type { CSSProperties } from 'react'

import { fontStackById } from '@/theme/fonts'
import { spacingPadding } from '@/theme/resolve'
import type { Theme } from '@/types'

const FONT_SCALE: Record<Theme['fontScale'], { size: number; lineHeight: number }> = {
  compact: { size: 0.875, lineHeight: 1.45 },
  normal: { size: 1, lineHeight: 1.5 },
  spacious: { size: 1.125, lineHeight: 1.6 },
}

export const defaultTheme: Theme = {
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
  fonts: {
    heading: 'nunito',
    body: 'nunito',
  },
  fontScale: 'normal',
  baseFontSize: 16,
  headingScale: 1.25,
  radius: 8,
  spacing: 'normal',
  buttonStyle: 'solid',
}

export function themeToCssVars(theme: Theme): CSSProperties {
  const scale = FONT_SCALE[theme.fontScale]
  const fontSize = `${theme.baseFontSize * scale.size}px`
  const sectionPad = spacingPadding(theme.spacing)
  const [py, px] = sectionPad.split(' ')

  return {
    '--store-primary': theme.colors.primary,
    '--store-secondary': theme.colors.secondary,
    '--store-background': theme.colors.background,
    '--store-surface': theme.colors.surface,
    '--store-text': theme.colors.text,
    '--store-text-muted': theme.colors.textMuted,
    '--store-border': theme.colors.border,
    '--store-success': theme.colors.success,
    '--store-font-heading': fontStackById(theme.fonts.heading),
    '--store-font-body': fontStackById(theme.fonts.body),
    '--store-font-size': fontSize,
    '--store-line-height': String(scale.lineHeight),
    '--store-heading-scale': String(theme.headingScale),
    '--store-radius': `${theme.radius}px`,
    '--store-space-section-y': py,
    '--store-space-section-x': px,
    '--store-button-style': theme.buttonStyle,
  } as CSSProperties
}
