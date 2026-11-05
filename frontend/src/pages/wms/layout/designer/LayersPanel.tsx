import { Eye, EyeOff, Lock, Unlock } from 'lucide-react'

import { LAYOUT_STORAGE_KINDS, type LayoutElementDto } from '@afterlead/shared'

import { cn } from '@/lib/utils'

export function LayersPanel({
  elements,
  roomLocked,
  lockedKeys,
  hiddenKeys,
  selectedIds,
  onSelect,
  onToggleLock,
  onToggleHide,
  onToggleRoomLock,
  onRename,
  onReorder,
}: {
  elements: LayoutElementDto[]
  roomLocked: boolean
  lockedKeys: string[]
  hiddenKeys: string[]
  selectedIds: string[]
  onSelect: (key: string) => void
  onToggleLock: (key: string) => void
  onToggleHide: (key: string) => void
  onToggleRoomLock: () => void
  onRename: (key: string, name: string) => void
  onReorder: (from: number, to: number) => void
}) {
  const areas = elements.filter((e) => e.kind === 'ZONE')
  const racks = elements.filter((e) =>
    LAYOUT_STORAGE_KINDS.includes(e.kind as (typeof LAYOUT_STORAGE_KINDS)[number]),
  )
  const other = elements.filter(
    (e) => e.kind !== 'ZONE' && !LAYOUT_STORAGE_KINDS.includes(e.kind as never),
  )

  const row = (el: LayoutElementDto, indent = false) => {
    const locked = lockedKeys.includes(el.clientKey)
    const hidden = hiddenKeys.includes(el.clientKey)
    const selected = selectedIds.includes(el.clientKey)
    return (
      <div
        key={el.clientKey}
        draggable
        onDragStart={(e) => e.dataTransfer.setData('text/layer-key', el.clientKey)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const fromKey = e.dataTransfer.getData('text/layer-key')
          const from = elements.findIndex((x) => x.clientKey === fromKey)
          const to = elements.findIndex((x) => x.clientKey === el.clientKey)
          if (from >= 0 && to >= 0 && from !== to) onReorder(from, to)
        }}
        className={cn(
          'group flex items-center gap-1 rounded-md px-1.5 py-1 text-[12px]',
          indent && 'ms-3',
          selected ? 'bg-[var(--settings-primary-soft)]' : 'hover:bg-[var(--settings-hover)]',
        )}
      >
        <button type="button" className="min-w-0 flex-1 truncate text-start" onClick={() => onSelect(el.clientKey)}>
          <input
            className="w-full bg-transparent text-[12px] outline-none"
            value={el.name ?? el.kind}
            onChange={(e) => onRename(el.clientKey, e.target.value)}
            onClick={(e) => e.stopPropagation()}
          />
        </button>
        <button type="button" title={hidden ? 'Show' : 'Hide'} onClick={() => onToggleHide(el.clientKey)}>
          {hidden ? <EyeOff className="size-3.5 opacity-60" /> : <Eye className="size-3.5 opacity-40 group-hover:opacity-70" />}
        </button>
        <button type="button" title={locked ? 'Unlock' : 'Lock'} onClick={() => onToggleLock(el.clientKey)}>
          {locked ? <Lock className="size-3.5 text-[var(--brand-accent,#f05a28)]" /> : <Unlock className="size-3.5 opacity-40 group-hover:opacity-70" />}
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-3 p-2 text-[var(--settings-label)]">
      <div>
        <p className="mb-1 px-1 text-[11px] font-medium text-[var(--settings-nav-group)]">Room</p>
        <div className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[12px] hover:bg-[var(--settings-hover)]">
          <span className="flex-1">Room outline</span>
          <button type="button" title={roomLocked ? 'Unlock room' : 'Lock room'} onClick={onToggleRoomLock}>
            {roomLocked ? <Lock className="size-3.5 text-[var(--brand-accent,#f05a28)]" /> : <Unlock className="size-3.5 opacity-60" />}
          </button>
        </div>
      </div>
      {areas.length ? (
        <div>
          <p className="mb-1 px-1 text-[11px] font-medium text-[var(--settings-nav-group)]">Areas</p>
          {areas.map((el) => row(el))}
        </div>
      ) : null}
      {racks.length ? (
        <div>
          <p className="mb-1 px-1 text-[11px] font-medium text-[var(--settings-nav-group)]">Racks</p>
          {racks.map((el) => row(el, true))}
        </div>
      ) : null}
      {other.length ? (
        <div>
          <p className="mb-1 px-1 text-[11px] font-medium text-[var(--settings-nav-group)]">Structure</p>
          {other.map((el) => row(el))}
        </div>
      ) : null}
    </div>
  )
}
