import type { CSSProperties } from 'react'

import {
  resolveAlign,
  resolveColor,
  resolveSpacing,
} from '@/theme/resolve'
import type { Theme } from '@/types'

import { APPEARANCE_DEFAULTS } from './appearance'

/** Overrides bloc — padding uniquement si explicitement modifié. */
export function buildBlockAppearanceStyle(
  props: Record<string, unknown>,
  theme: Theme,
): CSSProperties {
  const style: CSSProperties = {}

  const text = props.appearanceText
  if (text && text !== APPEARANCE_DEFAULTS.appearanceText) {
    style.color = resolveColor(text, theme, 'theme:text')
  }

  const padding = props.appearancePadding
  if (padding && padding !== 'theme:spacing' && padding !== APPEARANCE_DEFAULTS.appearancePadding) {
    style.padding = resolveSpacing(padding, theme)
  }

  const align = props.appearanceAlign
  const textAlign = resolveAlign(align)
  if (textAlign) style.textAlign = textAlign

  return style
}
