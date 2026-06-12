import { useEffect, useRef } from 'react'

import { partitionTemplateSections } from '@/lib/section-structure'
import { sectionOutlineLabel } from '@/lib/section-outline-label'
import { isSectionEditorHidden } from '@/lib/section-visibility'
import { themeToCssVars } from '@/lib/theme-style'
import { cn } from '@/lib/utils'
import { SECTION_REGISTRY, type SectionType } from '@/registry'
import { loadThemeFonts } from '@/theme/fonts'
import { useActiveTemplate, useEditorStore } from '@/store'
import type { Section } from '@/types'
import type { SectionVariant } from '@/types/section-variant'

import { OutlineAddSectionButton } from './OutlineAddButtons'

type CanvasProps = {
  onPickSectionType: (type: SectionType, templateIndex?: number) => void
  onPickSectionVariant?: (
    type: SectionType,
    variant: SectionVariant,
    templateIndex?: number,
  ) => void
  onBrowseSectionVariants?: (type: SectionType, templateIndex?: number) => void
}

function SectionInsertSlot({
  templateIndex,
  onPickSectionType,
  onPickSectionVariant,
  onBrowseSectionVariants,
}: {
  templateIndex: number
  onPickSectionType: (type: SectionType, templateIndex?: number) => void
  onPickSectionVariant?: CanvasProps['onPickSectionVariant']
  onBrowseSectionVariants?: CanvasProps['onBrowseSectionVariants']
}) {
  return (
    <div className="group/insert relative z-20 -my-px flex h-5 items-center justify-center">
      <div className="pointer-events-none absolute inset-x-6 top-1/2 h-px bg-[var(--editor-tree-accent)]/0 transition-colors group-hover/insert:bg-[var(--editor-tree-accent)]/35" />
      <div className="pointer-events-auto opacity-0 transition-opacity group-hover/insert:opacity-100">
        <OutlineAddSectionButton
          variant="inline"
          onAdd={(type) => onPickSectionType(type, templateIndex)}
          onAddVariant={(type, variant) =>
            onPickSectionVariant?.(type, variant, templateIndex)
          }
          onBrowseVariants={(type) => onBrowseSectionVariants?.(type, templateIndex)}
        />
      </div>
    </div>
  )
}

export function Canvas({
  onPickSectionType,
  onPickSectionVariant,
  onBrowseSectionVariants,
}: CanvasProps) {
  const template = useActiveTemplate()
  const device = useEditorStore((s) => s.device)
  const theme = useEditorStore((s) => s.theme)
  const selected = useEditorStore((s) => s.selected)
  const select = useEditorStore((s) => s.select)
  const scrollContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    loadThemeFonts(theme.fonts.heading, theme.fonts.body)
  }, [theme.fonts.heading, theme.fonts.body])

  useEffect(() => {
    if (!selected || selected.kind === 'theme') return

    const sectionId = selected.kind === 'section' ? selected.id : selected.sectionId
    const container = scrollContainerRef.current
    const target = container?.querySelector<HTMLElement>(
      `[data-editor-section-id="${sectionId}"]`,
    )
    if (!target) return

    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [selected])

  if (!template) return null

  const { header, template: templateSections, footer } = partitionTemplateSections(
    template.sections,
  )
  const selectedBlockId = selected?.kind === 'block' ? selected.id : null
  const selectedSectionId =
    selected?.kind === 'section'
      ? selected.id
      : selected?.kind === 'block'
        ? selected.sectionId
        : null
  const selectedFieldKey =
    selected?.kind === 'section' ? (selected.fieldKey ?? null) : null
  const selectedListIndex =
    selected?.kind === 'section' ? (selected.listIndex ?? null) : null

  const renderSection = (section: Section, templateIndex: number | null) => {
    const entry = SECTION_REGISTRY[section.type as SectionType]
    if (!entry) return null
    const { Component } = entry
    const hidden = isSectionEditorHidden(section.props)
    if (hidden) return null

    const isSectionSelected = selectedSectionId === section.id && selected?.kind === 'section'

    return (
      <div key={section.id}>
        {templateIndex !== null ? (
          <SectionInsertSlot
            templateIndex={templateIndex}
            onPickSectionType={onPickSectionType}
            onPickSectionVariant={onPickSectionVariant}
            onBrowseSectionVariants={onBrowseSectionVariants}
          />
        ) : null}
        <div
          data-editor-section-id={section.id}
          className={cn(
            'relative scroll-mt-6',
            isSectionSelected && 'outline outline-2 outline-[var(--editor-tree-accent)] outline-offset-[-2px]',
          )}
          onClick={(e) => {
            e.stopPropagation()
            select({ kind: 'section', id: section.id })
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') select({ kind: 'section', id: section.id })
          }}
          role="button"
          tabIndex={0}
        >
          {isSectionSelected ? (
            <span className="absolute top-0 left-0 z-30 rounded-br-md bg-[var(--editor-tree-accent)] px-2 py-0.5 text-xs font-medium text-white">
              {sectionOutlineLabel(section)}
            </span>
          ) : null}
                <Component
                  props={section.props}
                  blocks={section.blocks}
                  theme={theme}
                  mode="editor"
                  selectedBlockId={
                    selected?.kind === 'block' && selected.sectionId === section.id
                      ? selectedBlockId
                      : null
                  }
                  onSelectBlock={(blockId) =>
                    select({ kind: 'block', sectionId: section.id, id: blockId })
                  }
                  selectedFieldKey={
                    selected?.kind === 'section' && selected.id === section.id
                      ? selectedFieldKey
                      : null
                  }
                  selectedListIndex={
                    selected?.kind === 'section' && selected.id === section.id
                      ? selectedListIndex
                      : null
                  }
                  onSelectField={(fieldKey, listIndex) =>
                    select({
                      kind: 'section',
                      id: section.id,
                      fieldKey,
                      listIndex,
                    })
                  }
                />
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-muted/50">
      <div
        ref={scrollContainerRef}
        className="flex flex-1 items-start justify-center overflow-auto p-2"
        onClick={() => select(null)}
      >
        <div
          className={cn(
            'store-canvas min-h-[520px] overflow-hidden rounded-xl shadow-lg ring-1 ring-foreground/10 transition-[width]',
            device === 'desktop' ? 'w-full max-w-5xl' : 'w-[390px]',
          )}
          style={themeToCssVars(theme)}
          data-store-button-style={theme.buttonStyle}
          onClick={(e) => e.stopPropagation()}
        >
          {header ? renderSection(header, null) : null}
          {templateSections.length === 0 ? (
            <div className="px-6 py-10">
              <OutlineAddSectionButton
                onAdd={(type) => onPickSectionType(type, 0)}
                onAddVariant={(type, variant) =>
                  onPickSectionVariant?.(type, variant, 0)
                }
                onBrowseVariants={(type) => onBrowseSectionVariants?.(type, 0)}
              />
            </div>
          ) : (
            templateSections.map((section, index) => renderSection(section, index))
          )}
          {templateSections.length > 0 ? (
            <SectionInsertSlot
              templateIndex={templateSections.length}
              onPickSectionType={onPickSectionType}
              onPickSectionVariant={onPickSectionVariant}
              onBrowseSectionVariants={onBrowseSectionVariants}
            />
          ) : null}
          {footer ? renderSection(footer, null) : null}
        </div>
      </div>
    </div>
  )
}
