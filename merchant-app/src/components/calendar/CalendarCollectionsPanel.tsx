import { toast } from '@afterlead/ui'
import { GripVertical, MoreHorizontal, Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import { useAuth } from '@/auth/auth-context'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { getCalendarCollectionsAdapter } from '@/lib/calendar-collections-adapter'
import type {
  CalendarAppRow,
  CalendarAppSourceKey,
  CalendarCollectionVisibility,
  CalendarCustomRow,
  DeleteCalendarMode,
} from '@/lib/calendar-collections-types'
import { CALENDAR_SWATCHES } from '@/lib/calendar-collections-types'
import type { CalendarSource } from '@/lib/calendar-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { fetchTeam, type TeamMember } from '@/lib/team-api'
import { cn } from '@/lib/utils'

const APP_LABEL: Record<CalendarAppSourceKey, MessageKey> = {
  callbacks: 'calendar.source.callbacks',
  deliveries: 'calendar.source.deliveries',
  pickups: 'calendar.source.pickups',
  handouts: 'calendar.source.handouts',
  purchases: 'calendar.source.purchases',
  expenses: 'calendar.source.expenses',
  closed: 'calendar.source.closed',
  leaves: 'calendar.source.leaves',
}

function CalCheckSvg() {
  return (
    <svg viewBox="0 0 10 10" aria-hidden>
      <path
        d="M2 5.2 4.2 7.3 8 2.8"
        fill="none"
        stroke="#fff"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ColorSwatches({
  value,
  onChange,
}: {
  value: string
  onChange: (hex: string) => void
}) {
  const { t } = useI18n()
  const [hex, setHex] = useState(value)
  useEffect(() => setHex(value), [value])
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {CALENDAR_SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            className={cn(
              'size-5 rounded-full border border-black/10 dark:border-white/20',
              value.toLowerCase() === c.toLowerCase() && 'ring-2 ring-offset-1 ring-[color:var(--cal-ink)]',
            )}
            style={{ background: c }}
            aria-label={c}
            onClick={() => onChange(c)}
          />
        ))}
      </div>
      // typography-ignore — calendar mockup
      <label className="flex items-center gap-2 text-[12px] text-[color:var(--cal-ink2)]">
        <span>{t('calendar.collections.customHex')}</span>
        <input
          // typography-ignore — calendar mockup
          className="h-7 w-[88px] rounded-md border border-[color:var(--cal-line)] bg-transparent px-1.5 font-mono text-[12px]"
          value={hex}
          onChange={(e) => {
            const next = e.target.value
            setHex(next)
            if (/^#[0-9a-fA-F]{6}$/.test(next)) onChange(next)
          }}
        />
      </label>
    </div>
  )
}

export function CalendarCollectionsPanel({
  onVisibilityChange,
}: {
  /** Called when show/hide or show-only changes — maps to API `sources` filter. */
  onVisibilityChange: (sources: CalendarSource[]) => void
}) {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const tenantId = user?.tenantId ?? ''
  const userId = user?.id ?? ''
  const adapter = useMemo(() => getCalendarCollectionsAdapter(token), [token])

  const [app, setApp] = useState<CalendarAppRow[]>([])
  const [custom, setCustom] = useState<CalendarCustomRow[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [newOpen, setNewOpen] = useState(false)
  const [renameId, setRenameId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [shareId, setShareId] = useState<string | null>(null)
  const [deleteRow, setDeleteRow] = useState<CalendarCustomRow | null>(null)
  const [deleteMode, setDeleteMode] = useState<DeleteCalendarMode>('move')
  const [dragId, setDragId] = useState<string | null>(null)
  const [dragGroup, setDragGroup] = useState<'app' | 'custom' | null>(null)

  const [draftName, setDraftName] = useState('')
  const [draftColor, setDraftColor] = useState<string>(CALENDAR_SWATCHES[0]!)
  const [draftVis, setDraftVis] = useState<CalendarCollectionVisibility>('PRIVATE')
  const [draftMembers, setDraftMembers] = useState<string[]>([])

  const reload = useCallback(async () => {
    if (!tenantId || !userId) return
    const snap = await adapter.list({
      tenantId,
      userId,
      membershipRole: user?.membershipRole,
    })
    setApp(snap.app)
    setCustom(snap.custom)
    const sources: CalendarSource[] = []
    for (const a of snap.app) {
      if (!a.hidden && a.sourceKey !== 'leaves') sources.push(a.sourceKey)
    }
    for (const c of snap.custom) {
      if (c.hidden) continue
      if (c.legacyKey === 'personal') sources.push('personal')
      else if (c.legacyKey === 'team') sources.push('team')
      else {
        // Custom calendars still surface as personal in the range API until calendarId lands.
        if (!sources.includes('personal')) sources.push('personal')
      }
    }
    onVisibilityChange(sources)
  }, [adapter, tenantId, userId, user?.membershipRole, onVisibilityChange])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!token) return
    void fetchTeam(token)
      .then((r) => setMembers(r.members.filter((m) => !m.disabledAt)))
      .catch(() => setMembers([]))
  }, [token])

  async function toggleHidden(id: string, currentlyHidden: boolean) {
    await adapter.patchPref({ tenantId, userId }, id, { hidden: !currentlyHidden })
    await reload()
  }

  async function showOnly(id: string) {
    for (const a of app) {
      await adapter.patchPref({ tenantId, userId }, a.id, { hidden: a.id !== id })
    }
    for (const c of custom) {
      await adapter.patchPref({ tenantId, userId }, c.id, { hidden: c.id !== id })
    }
    await reload()
  }

  async function setColor(id: string, color: string, isApp: boolean) {
    if (isApp) {
      await adapter.patchPref({ tenantId, userId }, id, { color })
    } else {
      await adapter.patch({ tenantId, userId, membershipRole: user?.membershipRole }, id, { color })
    }
    await reload()
  }

  async function onDropReorder(group: 'app' | 'custom', targetId: string) {
    if (!dragId || dragGroup !== group || dragId === targetId) {
      setDragId(null)
      setDragGroup(null)
      return
    }
    const list = group === 'app' ? app.map((a) => a.id) : custom.map((c) => c.id)
    const from = list.indexOf(dragId)
    const to = list.indexOf(targetId)
    if (from < 0 || to < 0) return
    const next = [...list]
    next.splice(from, 1)
    next.splice(to, 0, dragId)
    await adapter.reorder({ tenantId, userId }, group, next)
    setDragId(null)
    setDragGroup(null)
    await reload()
  }

  async function createCalendar() {
    await adapter.create(
      { tenantId, userId },
      {
        name: draftName,
        color: draftColor,
        visibility: draftVis,
        memberUserIds: draftVis === 'MEMBERS' ? draftMembers : [],
      },
    )
    setNewOpen(false)
    setDraftName('')
    setDraftColor(CALENDAR_SWATCHES[0]!)
    setDraftVis('PRIVATE')
    setDraftMembers([])
    toast.success(t('calendar.collections.created'))
    await reload()
  }

  async function confirmDelete() {
    if (!deleteRow) return
    const name = deleteRow.name
    const res = await adapter.delete(
      { tenantId, userId, membershipRole: user?.membershipRole },
      deleteRow.id,
      deleteMode,
    )
    setDeleteRow(null)
    toast.success(t('calendar.collections.deleted', { name }), {
      durationMs: 10_000,
      action: {
        label: t('calendar.undo'),
        onClick: () => {
          void adapter.undoDelete({ tenantId, userId }, res.undoToken).then(() => reload())
        },
      },
    })
    await reload()
  }

  function rowChrome(
    id: string,
    group: 'app' | 'custom',
    opts: {
      label: string
      color: string
      hidden: boolean
      auto?: boolean
      menu: ReactNode
    },
  ) {
    return (
      <div
        key={id}
        className={cn('cal-src group relative', opts.hidden && 'is-off')}
        draggable
        onDragStart={() => {
          setDragId(id)
          setDragGroup(group)
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={() => void onDropReorder(group, id)}
        title={opts.auto ? t('calendar.collections.autoTooltip') : undefined}
      >
        <span
          className="absolute start-0 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-60"
          aria-hidden
        >
          // typography-ignore — calendar mockup
          <GripVertical className="size-3.5 text-[color:var(--cal-ink3)]" />
        </span>
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 ps-3"
          onClick={() => void toggleHidden(id, opts.hidden)}
          aria-pressed={!opts.hidden}
        >
          <span
            className={cn('cal-chk', opts.hidden && 'off')}
            style={opts.hidden ? undefined : { background: opts.color }}
          >
            {!opts.hidden ? <CalCheckSvg /> : null}
          </span>
          <span className="truncate text-start">{opts.label}</span>
        </button>
        <div className="ms-auto opacity-0 group-hover:opacity-100 focus-within:opacity-100">
          {opts.menu}
        </div>
      </div>
    )
  }

  return (
    <div className="cal-card sect p-3">
      {/* typography-ignore — calendar mockup */}
      <h4 className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-[color:var(--cal-ink3)]">
        {t('calendar.collections.appGroup')}
      </h4>
      <div className="mb-3 flex flex-col">
        {app.map((a) =>
          rowChrome(a.id, 'app', {
            label: t(APP_LABEL[a.sourceKey]),
            color: a.color,
            hidden: a.hidden,
            auto: true,
            menu: (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="cal-iconbtn size-6"
                    aria-label={t('calendar.collections.menu')}
                  >
                    <MoreHorizontal className="size-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <div className="px-2 py-1.5">
                    // typography-ignore — calendar mockup
                    <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                      {t('calendar.collections.color')}
                    </p>
                    <ColorSwatches value={a.color} onChange={(c) => void setColor(a.id, c, true)} />
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void showOnly(a.id)}>
                    {t('calendar.collections.showOnly')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ),
          }),
        )}
      </div>

      // typography-ignore — calendar mockup
      <h4 className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-[color:var(--cal-ink3)]">
        {t('calendar.collections.myGroup')}
      </h4>
      <div className="flex flex-col">
        {custom.map((c) => {
          const label =
            c.legacyKey === 'personal'
              ? t('calendar.source.personal')
              : c.legacyKey === 'team'
                ? t('calendar.source.team')
                : c.name
          return rowChrome(c.id, 'custom', {
            label,
            color: c.color,
            hidden: c.hidden,
            auto: c.isDefault,
            menu: (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="cal-iconbtn size-6"
                    aria-label={t('calendar.collections.menu')}
                  >
                    <MoreHorizontal className="size-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {c.canEdit ? (
                    <div className="px-2 py-1.5">
                      // typography-ignore — calendar mockup
                      <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                        {t('calendar.collections.color')}
                      </p>
                      <ColorSwatches value={c.color} onChange={(hex) => void setColor(c.id, hex, false)} />
                    </div>
                  ) : null}
                  {c.canEdit && !c.isDefault ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onSelect={() => {
                          setRenameId(c.id)
                          setRenameValue(c.name)
                        }}
                      >
                        {t('calendar.collections.rename')}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                  {c.canShare ? (
                    <DropdownMenuItem onSelect={() => setShareId(c.id)}>
                      {t('calendar.collections.share')}
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem onSelect={() => void showOnly(c.id)}>
                    {t('calendar.collections.showOnly')}
                  </DropdownMenuItem>
                  {c.canDelete ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-red-600 focus:text-red-600"
                        onSelect={() => {
                          setDeleteMode('move')
                          setDeleteRow(c)
                        }}
                      >
                        {t('calendar.collections.delete')}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ),
          })
        })}
      </div>

      <Popover open={newOpen} onOpenChange={setNewOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            // typography-ignore — calendar mockup
            className="cal-src mt-1 w-full justify-start text-[color:var(--cal-ink2)]"
          >
            <Plus className="size-3.5" />
            {t('calendar.collections.new')}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[280px] space-y-3 p-3" align="start">
          <div>
            // typography-ignore — calendar mockup
            <label className="mb-1 block text-[12px] font-medium">{t('calendar.collections.name')}</label>
            <input
              // typography-ignore — calendar mockup
              className="h-8 w-full rounded-md border border-[color:var(--cal-line)] bg-transparent px-2 text-[13px]"
              placeholder={t('calendar.collections.namePlaceholder')}
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              autoFocus
            />
          </div>
          <div>
            // typography-ignore — calendar mockup
            <p className="mb-1.5 text-[12px] font-medium">{t('calendar.collections.color')}</p>
            <ColorSwatches value={draftColor} onChange={setDraftColor} />
          </div>
          <div>
            // typography-ignore — calendar mockup
            <p className="mb-1.5 text-[12px] font-medium">{t('calendar.collections.visibility')}</p>
            <div className="flex flex-col gap-1">
              {(['PRIVATE', 'TEAM', 'MEMBERS'] as const).map((v) => (
                // typography-ignore — calendar mockup
                <label key={v} className="flex items-center gap-2 text-[13px]">
                  <input
                    type="radio"
                    name="cal-vis"
                    checked={draftVis === v}
                    onChange={() => setDraftVis(v)}
                  />
                  {t(
                    v === 'PRIVATE'
                      ? 'calendar.collections.visibility.private'
                      : v === 'TEAM'
                        ? 'calendar.collections.visibility.team'
                        : 'calendar.collections.visibility.members',
                  )}
                </label>
              ))}
            </div>
            {draftVis === 'MEMBERS' ? (
              <div className="mt-2 max-h-32 space-y-1 overflow-auto rounded-md border border-[color:var(--cal-line)] p-2">
                {members.map((m) => {
                  const uid = m.user.id
                  const checked = draftMembers.includes(uid)
                  return (
                    // typography-ignore — calendar mockup
                    <label key={m.id} className="flex items-center gap-2 text-[12px]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setDraftMembers((prev) =>
                            checked ? prev.filter((x) => x !== uid) : [...prev, uid],
                          )
                        }
                      />
                      <span className="truncate">{m.user.fullName || m.user.email}</span>
                    </label>
                  )
                })}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            // typography-ignore — calendar mockup
            className="cal-pill primary h-8 w-full text-[13px] font-medium"
            disabled={!draftName.trim()}
            onClick={() => void createCalendar()}
          >
            {t('calendar.collections.create')}
          </button>
        </PopoverContent>
      </Popover>

      <Dialog open={Boolean(renameId)} onOpenChange={(o) => !o && setRenameId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('calendar.collections.rename')}</DialogTitle>
          </DialogHeader>
          <input
            className="h-9 w-full rounded-md border border-surface-border bg-transparent px-3"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            autoFocus
          />
          <DialogFooter>
            <button type="button" className="cal-pill" onClick={() => setRenameId(null)}>
              {t('calendar.modal.cancel')}
            </button>
            <button
              type="button"
              className="cal-pill primary"
              onClick={() => {
                if (!renameId) return
                void adapter
                  .patch(
                    { tenantId, userId, membershipRole: user?.membershipRole },
                    renameId,
                    { name: renameValue },
                  )
                  .then(() => {
                    toast.success(t('calendar.collections.renamed'))
                    setRenameId(null)
                    return reload()
                  })
              }}
            >
              {t('calendar.modal.save')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(shareId)} onOpenChange={(o) => !o && setShareId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('calendar.collections.share')}</DialogTitle>
          </DialogHeader>
          {shareId
            ? (() => {
                const row = custom.find((c) => c.id === shareId)
                if (!row) return null
                return (
                  <div className="space-y-3">
                    <div className="flex flex-col gap-1">
                      {(['PRIVATE', 'TEAM', 'MEMBERS'] as const).map((v) => (
                        // typography-ignore — calendar mockup
                        <label key={v} className="flex items-center gap-2 text-[13px]">
                          <input
                            type="radio"
                            name="share-vis"
                            checked={row.visibility === v}
                            onChange={() =>
                              void adapter
                                .patch(
                                  { tenantId, userId, membershipRole: user?.membershipRole },
                                  shareId,
                                  { visibility: v },
                                )
                                .then(reload)
                            }
                          />
                          {t(
                            v === 'PRIVATE'
                              ? 'calendar.collections.visibility.private'
                              : v === 'TEAM'
                                ? 'calendar.collections.visibility.team'
                                : 'calendar.collections.visibility.members',
                          )}
                        </label>
                      ))}
                    </div>
                    {row.visibility === 'MEMBERS' ? (
                      <div className="max-h-40 space-y-1 overflow-auto rounded-md border border-surface-border p-2">
                        {members.map((m) => {
                          const uid = m.user.id
                          const checked = row.memberUserIds.includes(uid)
                          return (
                            // typography-ignore — calendar mockup
                            <label key={m.id} className="flex items-center gap-2 text-[12px]">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = checked
                                    ? row.memberUserIds.filter((x) => x !== uid)
                                    : [...row.memberUserIds, uid]
                                  void adapter
                                    .patch(
                                      { tenantId, userId, membershipRole: user?.membershipRole },
                                      shareId,
                                      { memberUserIds: next },
                                    )
                                    .then(reload)
                                }}
                              />
                              <span className="truncate">{m.user.fullName || m.user.email}</span>
                            </label>
                          )
                        })}
                      </div>
                    ) : null}
                  </div>
                )
              })()
            : null}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteRow)} onOpenChange={(o) => !o && setDeleteRow(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {t('calendar.collections.deleteTitle', { name: deleteRow?.name ?? '' })}
            </DialogTitle>
          </DialogHeader>
          // typography-ignore — calendar mockup
          <p className="text-[13px] text-muted-foreground">
            {t('calendar.collections.deleteBody', { n: deleteRow?.eventCount ?? 0 })}
          </p>
          <div className="flex flex-col gap-2">
            // typography-ignore — calendar mockup
            <label className="flex items-start gap-2 text-[13px]">
              <input
                type="radio"
                name="del-mode"
                checked={deleteMode === 'move'}
                onChange={() => setDeleteMode('move')}
              />
              <span>
                {t('calendar.collections.deleteMove', { n: deleteRow?.eventCount ?? 0 })}
              </span>
            </label>
            // typography-ignore — calendar mockup
            <label className="flex items-start gap-2 text-[13px]">
              <input
                type="radio"
                name="del-mode"
                checked={deleteMode === 'purge'}
                onChange={() => setDeleteMode('purge')}
              />
              <span>{t('calendar.collections.deletePurge')}</span>
            </label>
          </div>
          <DialogFooter>
            <button type="button" className="cal-pill" onClick={() => setDeleteRow(null)}>
              {t('calendar.modal.cancel')}
            </button>
            <button type="button" className="cal-pill primary" onClick={() => void confirmDelete()}>
              {t('calendar.collections.deleteConfirm')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Custom calendars available in the event modal / quick-create picker. */
export function useWritableCalendars() {
  const { token, user } = useAuth()
  const adapter = useMemo(() => getCalendarCollectionsAdapter(token), [token])
  const [rows, setRows] = useState<CalendarCustomRow[]>([])

  useEffect(() => {
    if (!user?.tenantId || !user.id) return
    void adapter
      .list({
        tenantId: user.tenantId,
        userId: user.id,
        membershipRole: user.membershipRole,
      })
      .then((s) => setRows(s.custom.filter((c) => c.canEdit || c.legacyKey != null)))
  }, [adapter, user?.tenantId, user?.id, user?.membershipRole])

  return rows
}
