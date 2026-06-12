import type { CSSProperties } from 'react'

import { buildAppearanceStyle } from '@/lib/appearance-style'
import { resolveSpacing } from '@/theme/resolve'
import type { Theme } from '@/types'

export type HeaderDensity = 'compact' | 'normal' | 'comfortable'

const DENSITY: Record<HeaderDensity, { minHeight: number; py: number }> = {
  compact: { minHeight: 56, py: 10 },
  normal: { minHeight: 68, py: 16 },
  comfortable: { minHeight: 84, py: 24 },
}

function parseDensity(value: unknown): HeaderDensity {
  if (value === 'compact' || value === 'comfortable') return value
  return 'normal'
}

/** Padding horizontal issu du token espacement thème (section appearancePadding ou theme:spacing). */
export function headerHorizontalPadding(
  props: Record<string, unknown>,
  theme: Theme,
): string {
  const pad = resolveSpacing(
    props.appearancePadding ?? 'theme:spacing',
    theme,
  )
  const parts = pad.trim().split(/\s+/)
  if (parts.length >= 2) return parts[1]
  return parts[0] ?? '1.5rem'
}

export function buildHeaderStyle(
  props: Record<string, unknown>,
  theme: Theme,
): CSSProperties {
  const density = DENSITY[parseDensity(props.density)]
  const px = headerHorizontalPadding(props, theme)
  const appearance = buildAppearanceStyle(props, theme)
  const { padding: _padding, ...appearanceWithoutPad } = appearance

  return {
    ...appearanceWithoutPad,
    paddingTop: density.py,
    paddingBottom: density.py,
    paddingLeft: px,
    paddingRight: px,
    minHeight: density.minHeight,
  }
}
