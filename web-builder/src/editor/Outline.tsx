import { useEffect, useState, type ReactNode } from 'react'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  GripVertical,
  LayoutTemplate,
  Palette,
  PanelLeft,
  PanelLeftClose,
} from 'lucide-react'

import { BLOCK_REGISTRY, type BlockType } from '@/blocks/registry'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  blockOutlineLabel,
  blockTreeSecondaryLabel,
  sectionTreePrimaryLabel,
  sectionTreeSecondaryLabel,
  type OutlineZoneKind,
} from '@/lib/section-outline-label'
import { isSectionEditorHidden } from '@/lib/section-visibility'
import { partitionTemplateSections } from '@/lib/section-structure'
import { bool } from '@/lib/props'
import { cn } from '@/lib/utils'
import { SECTION_REGISTRY, type SectionType } from '@/registry'
import { useActiveTemplate, useEditorStore, isFixedSection } from '@/store'
import type { Block, Section } from '@/types'
import type { SectionVariant } from '@/types/section-variant'

import { OutlineAddBlockButton, OutlineAddSectionButton } from './OutlineAddButtons'
import { ThemeSettingsPanel } from './ThemeSettingsPanel'

type SidebarTab = 'sections' | 'theme'

const ZONE_TITLES: Record<OutlineZoneKind, string> = {
  header: 'En-tête',
  template: 'Contenu de la page',
  footer: 'Pied de page',
}

function addBlockLabel(sectionType: string): string {
  if (sectionType === 'testimonials') return 'Ajouter un témoignage'
  return 'Ajouter un bloc'
}

function TreeRow({
  selected,
  hidden,
  draggable,
  dragHandleProps,
  leading,
  primary,
  secondary,
  trailing,
  onClick,
  indent = 0,
}: {
  selected: boolean
  hidden?: boolean
  draggable?: boolean
  dragHandleProps?: Record<string, unknown>
  leading?: ReactNode
  primary: string
  secondary?: string | null
  trailing?: ReactNode
  onClick: () => void
  indent?: number
}) {
  return (
    <div style={{ paddingLeft: `${indent}px` }} className="px-2">
      <div
        className={cn(
          'group/tree flex min-h-[34px] w-full items-center gap-1 rounded-md text-left transition-colors',
          selected
            ? 'bg-[var(--editor-tree-selection)] text-[var(--editor-tree-selection-foreground)] shadow-sm'
            : 'text-foreground hover:bg-muted/70',
          hidden && !selected && 'opacity-45',
        )}
      >
        {draggable ? (
          <span
            className={cn(
              'flex size-5 shrink-0 cursor-grab items-center justify-center rounded opacity-0 transition-opacity group-hover/tree:opacity-100',
              selected ? 'text-white/70' : 'text-muted-foreground',
            )}
            {...dragHandleProps}
          >
            <GripVertical className="size-3.5" />
          </span>
        ) : (
          <span className="size-5 shrink-0" />
        )}

        {leading}

        <button
          type="button"
          className="flex min-w-0 flex-1 flex-col items-start justify-center py-1.5 text-left"
          onClick={onClick}
        >
          <span className="w-full truncate text-[13px] font-medium leading-tight">{primary}</span>
          {secondary ? (
            <span
              className={cn(
                'w-full truncate text-[11px] leading-tight',
                selected ? 'text-white/75' : 'text-muted-foreground',
              )}
            >
              {secondary}
            </span>
          ) : null}
        </button>

        {trailing}
      </div>
    </div>
  )
}

function SortableBlockRow({
  block,
  selected,
  onSelect,
}: {
  block: Block
  selected: boolean
  onSelect: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: block.id })

  const entry = BLOCK_REGISTRY[block.type as BlockType]
  const Icon = entry?.icon
  const secondary = blockTreeSecondaryLabel(block)

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('relative', isDragging && 'opacity-50')}
    >
      <span className="absolute top-0 bottom-0 left-4 w-px bg-border" aria-hidden />
      <TreeRow
        indent={20}
        selected={selected}
        draggable
        dragHandleProps={{ ...attributes, ...listeners }}
        leading={
          Icon ? (
            <Icon
              className={cn(
                'size-3.5 shrink-0',
                selected ? 'text-white' : 'text-muted-foreground',
              )}
              strokeWidth={1.75}
            />
          ) : (
            <span className="size-3.5 shrink-0 rounded-full bg-muted" />
          )
        }
        primary={blockOutlineLabel(block)}
        secondary={secondary}
        onClick={onSelect}
      />
    </div>
  )
}

function SectionRow({
  section,
  zone,
  expanded,
  onToggleExpand,
  selectedSection,
  selectedBlockId,
  onSelectSection,
  onSelectBlock,
  onMoveBlock,
  onToggleHidden,
}: {
  section: Section
  zone: OutlineZoneKind
  expanded: boolean
  onToggleExpand: () => void
  selectedSection: boolean
  selectedBlockId: string | null
  onSelectSection: () => void
  onSelectBlock: (blockId: string) => void
  onMoveBlock: (from: number, to: number) => void
  onToggleHidden: () => void
}) {
  const fixed = isFixedSection(section.type)
  const entry = SECTION_REGISTRY[section.type as SectionType]
  const addBlock = useEditorStore((s) => s.addBlock)
  const allowedBlocks = entry?.allowedBlocks ?? []
  const canNestBlocks = allowedBlocks.length > 0
  const hidden = isSectionEditorHidden(section.props)
  const SectionIcon = entry?.icon
  const blockCount = section.blocks.length

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: section.id, disabled: fixed })

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const handleBlockDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const from = section.blocks.findIndex((b) => b.id === active.id)
    const to = section.blocks.findIndex((b) => b.id === over.id)
    if (from >= 0 && to >= 0) onMoveBlock(from, to)
  }

  const expandToggle = canNestBlocks ? (
    <button
      type="button"
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded',
        selectedSection ? 'hover:bg-white/15' : 'hover:bg-muted',
      )}
      onClick={(e) => {
        e.stopPropagation()
        onToggleExpand()
      }}
      aria-expanded={expanded}
      aria-label={expanded ? 'Replier les blocs' : 'Voir les blocs'}
    >
      {expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
    </button>
  ) : (
    <span className="size-5 shrink-0" />
  )

  const visibilityToggle = (
    <button
      type="button"
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded opacity-0 transition-opacity group-hover/tree:opacity-100',
        selectedSection ? 'hover:bg-white/15' : 'hover:bg-muted',
        hidden && 'opacity-100',
      )}
      onClick={(e) => {
        e.stopPropagation()
        onToggleHidden()
      }}
      title={hidden ? 'Afficher la section' : 'Masquer la section'}
    >
      {hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
    </button>
  )

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(isDragging && 'opacity-50')}
    >
      <TreeRow
        selected={selectedSection}
        hidden={hidden}
        draggable={!fixed}
        dragHandleProps={fixed ? undefined : { ...attributes, ...listeners }}
        leading={
          <>
            {expandToggle}
            {SectionIcon ? (
              <SectionIcon
                className={cn(
                  'size-3.5 shrink-0',
                  selectedSection ? 'text-white' : 'text-muted-foreground',
                )}
                strokeWidth={1.75}
              />
            ) : null}
          </>
        }
        primary={sectionTreePrimaryLabel(section, zone)}
        secondary={sectionTreeSecondaryLabel(section, zone)}
        trailing={
          <>
            {canNestBlocks && !expanded && blockCount > 0 ? (
              <span
                className={cn(
                  'mr-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums',
                  selectedSection ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground',
                )}
              >
                {blockCount}
              </span>
            ) : null}
            {visibilityToggle}
          </>
        }
        onClick={onSelectSection}
      />

      {canNestBlocks && expanded ? (
        <div className="relative pb-1">
          <span className="absolute top-0 bottom-2 left-4 w-px bg-border" aria-hidden />
          <div className="py-0.5 pl-5 pr-2">
            <OutlineAddBlockButton
              allowedBlocks={allowedBlocks}
              label={addBlockLabel(section.type)}
              onAdd={(type) => addBlock(section.id, type)}
            />
          </div>
          {section.blocks.length === 0 ? (
            <p className="pb-1 pl-7 pr-3 text-[11px] text-muted-foreground">
              Aucun bloc pour l’instant.
            </p>
          ) : null}
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleBlockDragEnd}
          >
            <SortableContext
              items={section.blocks.map((b) => b.id)}
              strategy={verticalListSortingStrategy}
            >
              {section.blocks.map((block) => (
                <SortableBlockRow
                  key={block.id}
                  block={block}
                  selected={selectedBlockId === block.id}
                  onSelect={() => onSelectBlock(block.id)}
                />
              ))}
            </SortableContext>
          </DndContext>
        </div>
      ) : null}
    </div>
  )
}

function OutlineZone({
  zone,
  count,
  children,
  footerAction,
  collapsed,
  onToggleCollapse,
}: {
  zone: OutlineZoneKind
  count?: number
  children: ReactNode
  footerAction?: ReactNode
  collapsed: boolean
  onToggleCollapse: () => void
}) {
  const title = ZONE_TITLES[zone]

  return (
    <section className="border-b border-border/60 last:border-b-0">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-muted/40"
        onClick={onToggleCollapse}
      >
        {collapsed ? (
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {title}
          </span>
          {count !== undefined && count > 0 ? (
            <span className="rounded-full bg-muted px-1.5 py-px text-[10px] font-medium tabular-nums text-muted-foreground">
              {count}
            </span>
          ) : null}
        </span>
      </button>

      {!collapsed ? (
        <>
          <div className="space-y-0.5 pb-1">{children}</div>
          {footerAction ? <div className="px-3 pb-3 pt-0.5">{footerAction}</div> : null}
        </>
      ) : null}
    </section>
  )
}

function TemplateEmptyState({
  onPickSectionType,
  onPickSectionVariant,
  onBrowseSectionVariants,
}: {
  onPickSectionType: (type: SectionType) => void
  onPickSectionVariant?: (type: SectionType, variant: SectionVariant) => void
  onBrowseSectionVariants?: (type: SectionType) => void
}) {
  return (
    <div className="mx-3 mb-2 rounded-lg border border-dashed border-border bg-muted/30 px-3 py-4 text-center">
      <p className="text-xs font-medium text-foreground">Page vide</p>
      <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
        Commencez par ajouter une section hero, des produits ou une FAQ.
      </p>
      <div className="mt-3">
        <OutlineAddSectionButton
          onAdd={onPickSectionType}
          onAddVariant={onPickSectionVariant}
          onBrowseVariants={onBrowseSectionVariants}
        />
      </div>
    </div>
  )
}

type OutlineProps = {
  onPickSectionType: (type: SectionType, templateIndex?: number) => void
  onPickSectionVariant?: (
    type: SectionType,
    variant: SectionVariant,
    templateIndex?: number,
  ) => void
  onBrowseSectionVariants?: (type: SectionType, templateIndex?: number) => void
}

export function Outline({
  onPickSectionType,
  onPickSectionVariant,
  onBrowseSectionVariants,
}: OutlineProps) {
  const template = useActiveTemplate()
  const select = useEditorStore((s) => s.select)
  const selection = useEditorStore((s) => s.selected)
  const moveSection = useEditorStore((s) => s.moveSection)
  const moveBlock = useEditorStore((s) => s.moveBlock)
  const updateSectionProps = useEditorStore((s) => s.updateSectionProps)
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('sections')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [zoneCollapsed, setZoneCollapsed] = useState<Record<string, boolean>>({
    header: false,
    template: false,
    footer: true,
  })
  const [collapsed, setCollapsed] = useState(false)

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  useEffect(() => {
    if (selection?.kind === 'theme') {
      setSidebarTab('theme')
      return
    }
    if (selection?.kind === 'section' || selection?.kind === 'block') {
      setSidebarTab('sections')
    }
  }, [selection?.kind])

  useEffect(() => {
    if (!template) return
    setExpanded((prev) => {
      const next = { ...prev }
      for (const section of template.sections) {
        const entry = SECTION_REGISTRY[section.type as SectionType]
        if ((entry?.allowedBlocks.length ?? 0) > 0 && next[section.id] === undefined) {
          next[section.id] = section.blocks.length > 0
        }
      }
      return next
    })
  }, [template])

  useEffect(() => {
    if (selection?.kind !== 'section' && selection?.kind !== 'block') return
    const sectionId = selection.kind === 'section' ? selection.id : selection.sectionId
    const section = template?.sections.find((s) => s.id === sectionId)
    if (!section) return
    const entry = SECTION_REGISTRY[section.type as SectionType]
    if ((entry?.allowedBlocks.length ?? 0) > 0) {
      setExpanded((prev) => ({ ...prev, [sectionId]: true }))
      const zone =
        section.type === 'header' ? 'header' : section.type === 'footer' ? 'footer' : 'template'
      setZoneCollapsed((prev) => ({ ...prev, [zone]: false }))
    }
  }, [selection, template?.sections])

  if (!template) return null

  const { header, template: templateZoneSections, footer } = partitionTemplateSections(
    template.sections,
  )

  const handleSectionDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const from = template.sections.findIndex((s) => s.id === active.id)
    const to = template.sections.findIndex((s) => s.id === over.id)
    if (from >= 0 && to >= 0) moveSection(from, to)
  }

  const toggleExpanded = (sectionId: string) => {
    setExpanded((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }))
  }

  const toggleZone = (zone: string) => {
    setZoneCollapsed((prev) => ({ ...prev, [zone]: !prev[zone] }))
  }

  const toggleHidden = (section: Section) => {
    updateSectionProps(section.id, {
      ...section.props,
      editorHidden: !bool(section.props.editorHidden, false),
    })
  }

  const renderSectionRow = (section: Section, zone: OutlineZoneKind) => (
    <SectionRow
      key={section.id}
      section={section}
      zone={zone}
      expanded={expanded[section.id] ?? false}
      onToggleExpand={() => toggleExpanded(section.id)}
      selectedSection={selection?.kind === 'section' && selection.id === section.id}
      selectedBlockId={
        selection?.kind === 'block' && selection.sectionId === section.id ? selection.id : null
      }
      onSelectSection={() => select({ kind: 'section', id: section.id })}
      onSelectBlock={(blockId) =>
        select({ kind: 'block', sectionId: section.id, id: blockId })
      }
      onMoveBlock={(from, to) => moveBlock(section.id, from, to)}
      onToggleHidden={() => toggleHidden(section)}
    />
  )

  const openThemeTab = () => {
    setSidebarTab('theme')
    select({ kind: 'theme' })
  }

  const openSectionsTab = () => {
    setSidebarTab('sections')
    if (selection?.kind === 'theme') select(null)
  }

  return (
    <aside
      className={cn(
        'flex h-full min-h-0 shrink-0 flex-col overflow-hidden border-r bg-card transition-[width] duration-200 ease-in-out',
        collapsed
          ? 'w-[var(--editor-sidebar-collapsed-width)]'
          : 'w-[var(--editor-sidebar-width)]',
      )}
    >
      {collapsed ? (
        <div className="flex flex-1 flex-col items-center gap-2 py-3">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                onClick={() => setCollapsed(false)}
              >
                <PanelLeft className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Afficher la structure</TooltipContent>
          </Tooltip>
          <LayoutTemplate className="size-4 text-[var(--editor-tree-accent)]" />
        </div>
      ) : (
        <>
          <div className="flex h-[var(--editor-topbar-height)] shrink-0 items-center gap-2 border-b px-2">
            <div className="flex min-w-0 flex-1 items-center gap-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant={sidebarTab === 'sections' ? 'secondary' : 'ghost'}
                    size="icon"
                    className="size-7 shrink-0"
                    onClick={openSectionsTab}
                  >
                    <LayoutTemplate className="size-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Sections</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant={sidebarTab === 'theme' ? 'secondary' : 'ghost'}
                    size="icon"
                    className="size-7 shrink-0"
                    onClick={openThemeTab}
                  >
                    <Palette className="size-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Thème</TooltipContent>
              </Tooltip>
              {sidebarTab === 'sections' ? (
                <div className="min-w-0 pl-1">
                  <p className="truncate text-xs font-semibold leading-none">Structure</p>
                  <p className="truncate text-[10px] text-muted-foreground">Page & blocs</p>
                </div>
              ) : (
                <div className="min-w-0 pl-1">
                  <p className="truncate text-xs font-semibold leading-none">Thème</p>
                  <p className="truncate text-[10px] text-muted-foreground">Couleurs & polices</p>
                </div>
              )}
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-6 shrink-0"
                  onClick={() => setCollapsed(true)}
                >
                  <PanelLeftClose className="size-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">Masquer</TooltipContent>
            </Tooltip>
          </div>

          <ScrollArea className="h-0 min-h-0 flex-1">
            {sidebarTab === 'theme' ? (
              <div className="p-3">
                <ThemeSettingsPanel />
              </div>
            ) : (
              <>
                {header ? (
                  <OutlineZone
                    zone="header"
                    collapsed={zoneCollapsed.header ?? false}
                    onToggleCollapse={() => toggleZone('header')}
                  >
                    {renderSectionRow(header, 'header')}
                  </OutlineZone>
                ) : null}

                <OutlineZone
                  zone="template"
                  count={templateZoneSections.length}
                  collapsed={zoneCollapsed.template ?? false}
                  onToggleCollapse={() => toggleZone('template')}
                  footerAction={
                    templateZoneSections.length > 0 ? (
                      <OutlineAddSectionButton
                        onAdd={(type) => onPickSectionType(type)}
                        onAddVariant={(type, variant) =>
                          onPickSectionVariant?.(type, variant)
                        }
                        onBrowseVariants={(type) => onBrowseSectionVariants?.(type)}
                      />
                    ) : null
                  }
                >
                  {templateZoneSections.length === 0 ? (
                    <TemplateEmptyState
                      onPickSectionType={onPickSectionType}
                      onPickSectionVariant={onPickSectionVariant}
                      onBrowseSectionVariants={onBrowseSectionVariants}
                    />
                  ) : (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleSectionDragEnd}
                    >
                      <SortableContext
                        items={templateZoneSections.map((s) => s.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        {templateZoneSections.map((section) =>
                          renderSectionRow(section, 'template'),
                        )}
                      </SortableContext>
                    </DndContext>
                  )}
                </OutlineZone>

                {footer ? (
                  <OutlineZone
                    zone="footer"
                    collapsed={zoneCollapsed.footer ?? true}
                    onToggleCollapse={() => toggleZone('footer')}
                  >
                    {renderSectionRow(footer, 'footer')}
                  </OutlineZone>
                ) : null}
              </>
            )}
          </ScrollArea>
        </>
      )}
    </aside>
  )
}
