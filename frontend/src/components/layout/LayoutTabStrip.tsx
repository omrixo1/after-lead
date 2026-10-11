import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { X } from 'lucide-react'
import { useMemo, useRef, type MouseEvent, type MutableRefObject } from 'react'
import { Link } from 'react-router-dom'

import { allNavItems, type NavIcon } from '@/config/navigation'
import { brandNavIconClass } from '@/components/layout/sidebar-nav-link'
import { academyNavIconClass, topbarTabIconActiveClass, topbarTabIconClass } from '@/lib/academy-ui'
import type { LayoutTab } from '@/lib/layout-tabs'
import { cn } from '@/lib/utils'

type SortableTabProps = {
  tab: LayoutTab
  active: boolean
  Icon: NavIcon | undefined
  brandIcon?: boolean
  onCloseTab: (event: MouseEvent<HTMLButtonElement>, href: string) => void
  /** Après un drag DnD, le navigateur envoie souvent un clic sur le lien : on bloque la navigation. */
  suppressLinkClickAfterDragRef: MutableRefObject<boolean>
}

function SortableLayoutTab({
  tab,
  active,
  Icon,
  brandIcon,
  onCloseTab,
  suppressLinkClickAfterDragRef,
}: SortableTabProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: tab.href,
  })

  const style = useMemo(
    () => ({
      transform: CSS.Transform.toString(transform),
      transition: isDragging ? undefined : transition,
    }),
    [transform, transition, isDragging],
  )

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'group relative flex h-7 min-w-[4.5rem] flex-1 basis-0 items-center gap-0.5 overflow-hidden rounded-md border px-2 text-xs font-medium sm:px-2.5',
        'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-200',
        'transition-[box-shadow,background-color,border-color,color,opacity] duration-200 ease-out',
        'touch-none',
        active
          ? 'z-10 border-slate-200 bg-white text-[#1F2937] shadow-sm dark:border-border dark:bg-card dark:text-foreground'
          : 'border-transparent bg-slate-200/60 text-slate-600 hover:bg-white/80 hover:text-slate-900 dark:bg-muted/40 dark:text-muted-foreground dark:hover:bg-card dark:hover:text-foreground',
        isDragging && 'z-50 scale-[1.02] cursor-grabbing opacity-90 shadow-md ring-2 ring-slate-300/40 dark:ring-border',
        !isDragging && 'cursor-grab active:cursor-grabbing',
      )}
      {...attributes}
      {...listeners}
      role="tab"
      aria-selected={active}
      aria-label={`${tab.title} — glisser pour réorganiser`}
    >
      <Link
        to={tab.href}
        tabIndex={-1}
        draggable={false}
        onDragStart={(e) => e.preventDefault()}
        onClick={(e) => {
          if (suppressLinkClickAfterDragRef.current) {
            e.preventDefault()
            suppressLinkClickAfterDragRef.current = false
          }
        }}
        className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 pr-0.5 outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-slate-400/50 dark:focus-visible:ring-border"
      >
        {Icon ? (
          <Icon
            className={
              brandIcon
                ? brandNavIconClass('xs')
                : cn(
                    'size-3 shrink-0',
                    active ? topbarTabIconActiveClass : topbarTabIconClass,
                  )
            }
            aria-hidden
          />
        ) : null}
        <span className="min-w-0 flex-1 truncate">{tab.title}</span>
      </Link>
      <button
        type="button"
        className={cn(
          'flex size-4 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-muted dark:hover:text-foreground',
          active ? 'opacity-100' : 'opacity-70 group-hover:opacity-100',
        )}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => onCloseTab(event, tab.href)}
        aria-label={`Fermer ${tab.title}`}
      >
        <X className={cn('size-2.5', academyNavIconClass)} aria-hidden />
      </button>
    </div>
  )
}

type LayoutTabStripProps = {
  tabs: LayoutTab[]
  currentHref: string
  onReorder: (next: LayoutTab[]) => void
  onCloseTab: (event: MouseEvent<HTMLButtonElement>, href: string) => void
}

export function LayoutTabStrip({ tabs, currentHref, onReorder, onCloseTab }: LayoutTabStripProps) {
  const ids = useMemo(() => tabs.map((t) => t.href), [tabs])
  const suppressLinkClickAfterDragRef = useRef(false)

  const sensors = useSensors(
    /** Légèrement plus qu’un clic pour distinguer navigation (lien) et réorganisation. */
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = tabs.findIndex((t) => t.href === active.id)
    const newIndex = tabs.findIndex((t) => t.href === over.id)
    if (oldIndex < 0 || newIndex < 0) return
    onReorder(arrayMove(tabs, oldIndex, newIndex))
  }

  return (
    <div className="min-w-0 flex-1">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={(event) => {
          suppressLinkClickAfterDragRef.current = true
          handleDragEnd(event)
          window.setTimeout(() => {
            suppressLinkClickAfterDragRef.current = false
          }, 150)
        }}
        onDragCancel={() => {
          suppressLinkClickAfterDragRef.current = true
          window.setTimeout(() => {
            suppressLinkClickAfterDragRef.current = false
          }, 150)
        }}
      >
        <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
          <div
            className="flex w-full min-w-0 items-center gap-1 overflow-x-auto overflow-y-hidden"
            role="tablist"
            aria-label="Onglets ouverts"
          >
            {tabs.map((tab) => {
              const item = allNavItems.find((navItem) => navItem.href === tab.href)
              const Icon = item?.icon
              const brandIcon = item?.brandIcon
              const active = tab.href === currentHref
              return (
                <SortableLayoutTab
                  key={tab.href}
                  tab={tab}
                  active={active}
                  Icon={Icon}
                  brandIcon={brandIcon}
                  onCloseTab={onCloseTab}
                  suppressLinkClickAfterDragRef={suppressLinkClickAfterDragRef}
                />
              )
            })}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  )
}
