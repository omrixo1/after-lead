import { BLOCK_REGISTRY, type BlockType } from '@/blocks/registry'
import { SECTION_REGISTRY, type SectionType } from '@/registry'
import { createBlockId } from '@/lib/utils'
import type { Block, Section } from '@/types'
import type { SectionVariant, SectionVariantBlock } from '@/types/section-variant'

const EDITOR_ONLY_PROP_KEYS = new Set(['editorHidden'])

/** Props à exclure lors de la sauvegarde d’une variante tenant. */
export function stripEditorOnlyProps(props: Record<string, unknown>): Record<string, unknown> {
  const next = { ...props }
  for (const key of EDITOR_ONLY_PROP_KEYS) {
    delete next[key]
  }
  return next
}

export function sectionToVariantPayload(section: Section): {
  sectionType: string
  props: Record<string, unknown>
  blocks: SectionVariantBlock[]
} {
  return {
    sectionType: section.type,
    props: stripEditorOnlyProps(structuredClone(section.props)),
    blocks: section.blocks.map((b) => ({
      type: b.type,
      props: structuredClone(b.props),
    })),
  }
}

function cloneVariantBlocks(blocks: SectionVariantBlock[] | undefined): Block[] {
  if (!blocks?.length) return []
  return blocks.map((spec) => {
    const entry = BLOCK_REGISTRY[spec.type as BlockType]
    const defaults = entry?.defaults ?? {}
    return {
      id: createBlockId(),
      type: spec.type,
      props: structuredClone({ ...defaults, ...spec.props }),
    }
  })
}

/** Insère une copie profonde — copy-not-link avec la variante source. */
export function sectionFromVariant(sectionType: SectionType, variant: SectionVariant): Section {
  const entry = SECTION_REGISTRY[sectionType]
  const baseDefaults = entry?.defaults ?? {}

  return {
    id: createBlockId(),
    type: sectionType,
    props: structuredClone({ ...baseDefaults, ...variant.props }),
    blocks: cloneVariantBlocks(variant.blocks),
  }
}

export function createBlankVariant(sectionType: SectionType): SectionVariant {
  const entry = SECTION_REGISTRY[sectionType]
  return {
    id: '__blank__',
    sectionType,
    label: 'Vide — personnaliser',
    thumbnail: '/section-variants/blank.svg',
    props: structuredClone(entry.defaults) as Record<string, unknown>,
    blocks: [],
    scope: 'builtin',
  }
}
