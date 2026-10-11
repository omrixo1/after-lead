import { Trash2, type LucideIcon } from 'lucide-react'

import { BLOCK_REGISTRY } from '@/blocks/registry'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { isFixedSectionType } from '@/lib/sections'
import {
  blockOutlineLabel,
  sectionTreePrimaryLabel,
  sectionTreeSecondaryLabel,
} from '@/lib/section-outline-label'
import { isSectionVariantType } from '@/types/section-variant'
import { SECTION_REGISTRY } from '@/registry'
import { useActiveTemplate, useEditorStore } from '@/store'
import type { FieldSchema } from '@/types'

import { CodOrderFormSettingsFields } from './CodOrderFormSettingsFields'
import { HeaderSettingsFields } from './HeaderSettingsFields'
import { NewsletterSettingsFields } from './NewsletterSettingsFields'
import { SlideSettingsFields } from './SlideSettingsFields'
import { TestimonialItemSettingsFields } from './TestimonialItemSettingsFields'
import { TestimonialsSettingsFields } from './TestimonialsSettingsFields'
import { SaveSectionVariantButton } from './SaveSectionVariantDialog'
import { SchemaFields } from './SchemaFields'

export function SettingsPanel() {
  const selected = useEditorStore((s) => s.selected)
  const theme = useEditorStore((s) => s.theme)
  const updateSectionProps = useEditorStore((s) => s.updateSectionProps)
  const updateBlockProps = useEditorStore((s) => s.updateBlockProps)
  const removeSection = useEditorStore((s) => s.removeSection)
  const removeBlock = useEditorStore((s) => s.removeBlock)
  const template = useActiveTemplate()

  let title = 'Paramètres'
  let subtitle: string | null = null
  let Icon: LucideIcon | null = null
  let sectionType: string | null = null
  let blockType: string | null = null
  let fields: FieldSchema[] = []
  let values: Record<string, unknown> = {}
  let onChange = (_: Record<string, unknown>) => {}
  let onRemove: (() => void) | null = null
  let removeLabel = 'Supprimer'
  let selectedSection: import('@/types').Section | null = null

  if (selected?.kind === 'section' && template) {
    const section = template.sections.find((s) => s.id === selected.id)
    if (section) {
      selectedSection = section
      const entry = SECTION_REGISTRY[section.type as keyof typeof SECTION_REGISTRY]
      title = entry?.label ?? 'Section'
      Icon = entry?.icon ?? null
      subtitle =
        sectionTreeSecondaryLabel(section, 'template') ??
        sectionTreePrimaryLabel(section, 'template')
      if (subtitle === title) subtitle = null
      sectionType = section.type
      fields = [...(entry?.fields ?? []), ...(entry?.appearanceFields ?? [])]
      values = section.props
      onChange = (props) => updateSectionProps(section.id, props)
      if (!isFixedSectionType(section.type)) {
        onRemove = () => removeSection(section.id)
        removeLabel = 'Supprimer la section'
      }
    }
  } else if (selected?.kind === 'block' && template) {
    const section = template.sections.find((s) => s.id === selected.sectionId)
    const block = section?.blocks.find((b) => b.id === selected.id)
    if (block) {
      const entry = BLOCK_REGISTRY[block.type as keyof typeof BLOCK_REGISTRY]
      title = entry?.label ?? 'Bloc'
      Icon = entry?.icon ?? null
      subtitle = blockOutlineLabel(block)
      if (subtitle === title) subtitle = null
      blockType = block.type
      fields = [...(entry?.fields ?? []), ...(entry?.appearanceFields ?? [])]
      values = block.props
      onChange = (props) => updateBlockProps(selected.sectionId, block.id, props)
      onRemove = () => removeBlock(selected.sectionId, block.id)
      removeLabel = 'Supprimer le bloc'
    }
  }

  const hasSelection = selected?.kind === 'section' || selected?.kind === 'block'

  return (
    <aside className="flex h-full min-h-0 w-[var(--editor-inspector-width)] shrink-0 flex-col border-l bg-card">
      <div className="flex h-[var(--editor-topbar-height)] shrink-0 items-center gap-2 border-b px-3">
        {Icon && hasSelection ? (
          <Icon className="size-4 shrink-0 text-[var(--editor-tree-accent)]" strokeWidth={1.75} />
        ) : null}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xs font-semibold leading-tight">{title}</h2>
          {subtitle ? (
            <p className="truncate text-[10px] leading-tight text-muted-foreground">{subtitle}</p>
          ) : hasSelection ? (
            <p className="text-[10px] leading-tight text-muted-foreground">Paramètres</p>
          ) : null}
        </div>
      </div>

      <ScrollArea className="h-0 min-h-0 flex-1">
        <div className="p-3">
          {!selected || selected.kind === 'theme' ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {selected?.kind === 'theme'
                ? 'Les réglages du thème sont dans le panneau de gauche (icône palette).'
                : 'Sélectionnez une section ou un bloc dans la structure ou l’aperçu.'}
            </p>
          ) : sectionType === 'header' ? (
            <HeaderSettingsFields values={values} onChange={onChange} theme={theme} />
          ) : sectionType === 'codOrderForm' ? (
            <CodOrderFormSettingsFields values={values} onChange={onChange} theme={theme} />
          ) : sectionType === 'newsletter' ? (
            <NewsletterSettingsFields values={values} onChange={onChange} theme={theme} />
          ) : sectionType === 'testimonials' ? (
            <TestimonialsSettingsFields values={values} onChange={onChange} theme={theme} />
          ) : blockType === 'slide' ? (
            <SlideSettingsFields values={values} onChange={onChange} theme={theme} />
          ) : blockType === 'testimonialItem' ? (
            <TestimonialItemSettingsFields values={values} onChange={onChange} theme={theme} />
          ) : (
            <SchemaFields
              fields={fields}
              values={values}
              onChange={onChange}
              theme={theme}
              focusFieldKey={
                selected?.kind === 'section' ? (selected.fieldKey ?? null) : null
              }
              focusListIndex={
                selected?.kind === 'section' ? (selected.listIndex ?? null) : null
              }
            />
          )}
        </div>
      </ScrollArea>

      {hasSelection ? (
        <div className="shrink-0 space-y-2 border-t bg-card p-3">
          {selectedSection && isSectionVariantType(selectedSection.type) ? (
            <SaveSectionVariantButton section={selectedSection} />
          ) : null}
          {onRemove ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-full justify-start text-destructive hover:text-destructive"
              onClick={onRemove}
            >
              <Trash2 className="size-3.5" />
              {removeLabel}
            </Button>
          ) : null}
        </div>
      ) : null}
    </aside>
  )
}
