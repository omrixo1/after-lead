import type { CSSProperties } from 'react'

import { LAYOUT_DEFAULTS } from '@/lib/layout'
import { cn } from '@/lib/utils'
import {
  resolveAlign,
  resolveColor,
  resolveSpacing,
  spacingPadding,
} from '@/theme/resolve'
import type { Theme } from '@/types'

import { APPEARANCE_DEFAULTS } from './appearance'
import { bool, str } from './props'

export type SectionShell = {
  id?: string
  style: CSSProperties
  contentClassName: string
  contentAlignClass: string
}

export function sanitizeSectionAnchorId(value: unknown): string | undefined {
  const raw = str(value).trim().toLowerCase()
  if (!raw) return undefined
  const slug = raw.replace(/[^a-z0-9_-]/g, '-').replace(/^-+|-+$/g, '')
  return slug || undefined
}

export function sectionHorizontalPadding(
  props: Record<string, unknown>,
  theme: Theme,
): string {
  const padding =
    props.appearancePadding ?? APPEARANCE_DEFAULTS.appearancePadding
  const resolved = resolveSpacing(padding, theme)
  const parts = resolved.trim().split(/\s+/)
  if (parts.length >= 2) return parts[1]
  return parts[0] ?? '1.5rem'
}

function themeVerticalPaddingPx(theme: Theme): number {
  const [py] = spacingPadding(theme.spacing).split(/\s+/)
  const rem = parseFloat(py)
  return Number.isFinite(rem) ? Math.round(rem * 16) : 48
}

export function resolveLayoutPaddingPx(
  value: unknown,
  theme: Theme,
  side: 'top' | 'bottom',
): number {
  const n = Number(value)
  if (Number.isFinite(n) && n >= 0) return n
  void side
  return themeVerticalPaddingPx(theme)
}

export function resolveContentAlignClass(props: Record<string, unknown>): string {
  const layoutAlign = resolveAlign(props.layoutContentAlign)
  const appearanceAlign = resolveAlign(
    props.appearanceAlign ?? APPEARANCE_DEFAULTS.appearanceAlign,
  )
  const align = layoutAlign ?? appearanceAlign
  if (align === 'center') return 'text-center'
  if (align === 'right') return 'text-right'
  return 'text-left'
}

export function imageGridAlignClass(props: Record<string, unknown>): string {
  const vertical = str(props.layoutVerticalAlign, 'center')
  if (vertical === 'top') return 'items-start'
  if (vertical === 'bottom') return 'items-end'
  return 'items-center'
}

export function resolveLayoutWidth(props: Record<string, unknown>): 'boxed' | 'full' {
  const width = str(props.layoutWidth ?? LAYOUT_DEFAULTS.layoutWidth, 'boxed')
  return width === 'full' ? 'full' : 'boxed'
}

export function buildAppearanceStyle(
  props: Record<string, unknown>,
  theme: Theme,
): CSSProperties {
  const bg =
    props.appearanceBackground ?? APPEARANCE_DEFAULTS.appearanceBackground
  const text = props.appearanceText ?? APPEARANCE_DEFAULTS.appearanceText
  const align =
    props.appearanceAlign ?? APPEARANCE_DEFAULTS.appearanceAlign

  const style: CSSProperties = {
    backgroundColor: resolveColor(bg, theme, 'theme:background'),
    color: resolveColor(text, theme, 'theme:text'),
    paddingTop: resolveLayoutPaddingPx(props.layoutPaddingTop, theme, 'top'),
    paddingBottom: resolveLayoutPaddingPx(props.layoutPaddingBottom, theme, 'bottom'),
    paddingLeft: sectionHorizontalPadding(props, theme),
    paddingRight: sectionHorizontalPadding(props, theme),
  }

  const textAlign = resolveAlign(align)
  if (textAlign) style.textAlign = textAlign

  return style
}

/** Conteneur interne — largeur encadrée ou pleine largeur. */
export function resolveSectionContentClassName(
  props: Record<string, unknown>,
): string {
  if (resolveLayoutWidth(props) === 'full') {
    return 'store-section-content w-full'
  }
  return 'store-section-content mx-auto w-full max-w-6xl'
}

/** @deprecated Utiliser resolveSectionContentClassName */
export function sectionContentClassName(props: Record<string, unknown>): string {
  return resolveSectionContentClassName(props)
}

export function buildSectionShell(
  props: Record<string, unknown>,
  theme: Theme,
): SectionShell {
  return {
    id: sanitizeSectionAnchorId(props.sectionAnchorId),
    style: buildAppearanceStyle(props, theme),
    contentClassName: resolveSectionContentClassName(props),
    contentAlignClass: resolveContentAlignClass(props),
  }
}

/** Classes flex/grid pour colonnes image + texte (sections image). */
export function imageLayoutClasses(props: Record<string, unknown>): {
  image: string
  text: string
} {
  const imagePosition = str(props.imagePosition, 'left')
  const mobileImageFirst = bool(props.mobileImageFirst, false)
  return {
    image: cn(
      imagePosition === 'right' ? 'md:order-2' : 'md:order-1',
      mobileImageFirst ? 'order-1' : 'order-2',
    ),
    text: cn(
      imagePosition === 'right' ? 'md:order-1' : 'md:order-2',
      mobileImageFirst ? 'order-2' : 'order-1',
    ),
  }
}
