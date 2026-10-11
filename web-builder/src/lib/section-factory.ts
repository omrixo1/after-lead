import { BLOCK_REGISTRY, type BlockType } from '@/blocks/registry'
import { SECTION_REGISTRY, type SectionType } from '@/registry'
import type { Block, Section } from '@/types'

export type BlockSpec = {
  id: string
  type: BlockType
  props?: Record<string, unknown>
}

/** Construit une section identique à « Ajouter une section » dans le builder (defaults registre). */
export function buildSection(
  type: SectionType,
  id: string,
  options?: {
    props?: Record<string, unknown>
    blocks?: BlockSpec[]
  },
): Section {
  const entry = SECTION_REGISTRY[type]
  const blocks: Block[] = (options?.blocks ?? []).map((spec) => {
    const blockEntry = BLOCK_REGISTRY[spec.type]
    return {
      id: spec.id,
      type: spec.type,
      props: { ...blockEntry.defaults, ...spec.props },
    }
  })

  return {
    id,
    type,
    props: { ...entry.defaults, ...options?.props },
    blocks,
  }
}
