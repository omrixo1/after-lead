import { BLOCK_REGISTRY, type BlockType } from '@/blocks/registry'
import { SECTION_REGISTRY, type SectionType } from '@/registry'
import type { Block, Section } from '@/types'

export type OutlineZoneKind = 'header' | 'template' | 'footer'

function truncate(text: string, max = 32): string {
  const t = text.trim()
  if (t.length <= max) return t
  return `${t.slice(0, max - 1)}…`
}

function propLabel(props: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = props[key]
    if (typeof value === 'string' && value.trim()) return truncate(value)
  }
  return null
}

function sectionTypeLabel(section: Section): string {
  const entry = SECTION_REGISTRY[section.type as SectionType]
  return entry?.label ?? section.type
}

function sectionContentHint(section: Section): string | null {
  return (
    propLabel(section.props, ['heading', 'title', 'eyebrow']) ??
    (section.type === 'featuredProducts' ? propLabel(section.props, ['sectionTitle']) : null) ??
    (section.type === 'header' ? propLabel(section.props, ['storeName']) : null) ??
    (section.type === 'footer' ? propLabel(section.props, ['copyright']) : null)
  )
}

/** Titre principal dans l’arbre — court, sans répéter le nom de zone. */
export function sectionTreePrimaryLabel(section: Section, zone: OutlineZoneKind): string {
  const typeLabel = sectionTypeLabel(section)
  const hint = sectionContentHint(section)

  if (zone === 'header') {
    return hint ?? typeLabel
  }
  if (zone === 'footer') {
    return typeLabel
  }
  return hint ?? typeLabel
}

/** Sous-titre (type de section) — affiché seulement quand le titre vient du contenu. */
export function sectionTreeSecondaryLabel(section: Section, zone: OutlineZoneKind): string | null {
  const typeLabel = sectionTypeLabel(section)
  const hint = sectionContentHint(section)

  if (zone === 'footer' && hint && hint !== typeLabel) {
    return truncate(hint, 28)
  }
  if (zone === 'template' && hint) {
    return typeLabel
  }
  return null
}

/** @deprecated Préférer sectionTreePrimaryLabel + sectionTreeSecondaryLabel */
export function sectionOutlineLabel(section: Section): string {
  const typeLabel = sectionTypeLabel(section)
  const hint = sectionContentHint(section)
  return hint ? `${typeLabel} — ${hint}` : typeLabel
}

export function blockOutlineLabel(block: Block): string {
  const entry = BLOCK_REGISTRY[block.type as BlockType]
  const base = entry?.label ?? block.type
  const detail = propLabel(block.props, [
    'text',
    'title',
    'heading',
    'name',
    'author',
    'question',
  ])
  return detail ?? base
}

export function blockTreeSecondaryLabel(block: Block): string | null {
  const entry = BLOCK_REGISTRY[block.type as BlockType]
  const base = entry?.label ?? block.type
  const detail = propLabel(block.props, [
    'text',
    'title',
    'heading',
    'name',
    'author',
    'question',
  ])
  return detail ? base : null
}
