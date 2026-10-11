import { Plus } from 'lucide-react'

import { BLOCK_REGISTRY, type BlockType } from '@/blocks/registry'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { isAddableSectionType } from '@/lib/sections'
import { cn } from '@/lib/utils'
import { SECTION_REGISTRY, type SectionType } from '@/registry'
import type { SectionVariant } from '@/types/section-variant'
import { isSectionVariantType } from '@/types/section-variant'

import { SectionTypeAddSubmenu } from './SectionTypeAddSubmenu'

const dashedAddClass =
  'flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-[var(--editor-tree-accent)]/40 bg-[var(--editor-tree-accent)]/[0.03] px-2.5 py-2 text-xs font-medium text-[var(--editor-tree-accent)] transition-colors hover:border-[var(--editor-tree-accent)]/60 hover:bg-[var(--editor-tree-accent)]/8'

const nestedAddClass =
  'flex w-full items-center gap-1.5 rounded-md border border-dashed border-transparent px-2 py-1.5 text-left text-[11px] font-medium text-[var(--editor-tree-accent)] transition-colors hover:border-[var(--editor-tree-accent)]/25 hover:bg-[var(--editor-tree-accent)]/6'

type OutlineAddSectionButtonProps = {
  onAdd: (type: SectionType) => void
  onAddVariant?: (type: SectionType, variant: SectionVariant) => void
  onBrowseVariants?: (type: SectionType) => void
  className?: string
  /** Bouton compact « + » pour insertion inline sur le canvas. */
  variant?: 'dashed' | 'inline'
}

export function OutlineAddSectionButton({
  onAdd,
  onAddVariant,
  onBrowseVariants,
  className,
  variant = 'dashed',
}: OutlineAddSectionButtonProps) {
  const addable = (
    Object.entries(SECTION_REGISTRY) as [SectionType, (typeof SECTION_REGISTRY)[SectionType]][]
  ).filter(([type]) => isAddableSectionType(type))

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {variant === 'inline' ? (
          <button
            type="button"
            className={cn(
              'flex size-7 items-center justify-center rounded-full bg-[var(--editor-tree-accent)] text-white shadow-md transition-transform hover:scale-105',
              className,
            )}
            aria-label="Ajouter une section"
          >
            <Plus className="size-4" strokeWidth={2.5} />
          </button>
        ) : (
          <button type="button" className={cn(dashedAddClass, className)}>
            <Plus className="size-4 shrink-0" strokeWidth={2.25} />
            <span>Ajouter une section</span>
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 w-56 overflow-y-auto">
        {addable.map(([type, entry]) => {
          const Icon = entry.icon
          if (isSectionVariantType(type) && onAddVariant) {
            return (
              <SectionTypeAddSubmenu
                key={type}
                type={type}
                label={entry.label}
                icon={Icon}
                onPickVariant={onAddVariant}
                onBrowseVariants={onBrowseVariants}
              />
            )
          }
          return (
            <DropdownMenuItem key={type} onClick={() => onAdd(type)}>
              <Icon className="size-4 text-primary" />
              {entry.label}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

type OutlineAddBlockButtonProps = {
  allowedBlocks: string[]
  onAdd: (type: BlockType) => void
  label?: string
  className?: string
}

export function OutlineAddBlockButton({
  allowedBlocks,
  onAdd,
  label = 'Ajouter un bloc',
  className,
}: OutlineAddBlockButtonProps) {
  if (allowedBlocks.length === 0) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn(nestedAddClass, className)}>
          <Plus className="size-3.5 shrink-0" strokeWidth={2.25} />
          <span>{label}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        {allowedBlocks.map((type) => {
          const entry = BLOCK_REGISTRY[type as BlockType]
          if (!entry) return null
          const Icon = entry.icon
          return (
            <DropdownMenuItem key={type} onClick={() => onAdd(type as BlockType)}>
              <Icon className="size-4" />
              {entry.label}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
