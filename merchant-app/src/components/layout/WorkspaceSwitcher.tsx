import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronsUpDown } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'

import { toast } from '@afterlead/ui'
import { Building2 } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
import {
  Dropzone,
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { RailTooltip } from '@/components/layout/sidebar-rail'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { stableLogoColor } from '@/lib/workspace-logo-color'
import {
  createWorkspace,
  fetchWorkspaces,
  switchWorkspace,
  type WorkspaceRow,
} from '@/lib/workspace-api'
import { applyWorkspaceSwitch } from '@/lib/workspace-switch'
import {
  abortWorkspaceSwitchOverlay,
  beginWorkspaceSwitchOverlay,
  isWorkspaceSwitchInFlight,
} from '@/lib/workspace-switch-state'

const ROLE_KEY: Record<MembershipRole, MessageKey> = {
  OWNER: 'workspace.role.OWNER',
  TENANT_ADMIN: 'workspace.role.TENANT_ADMIN',
  AGENT: 'workspace.role.AGENT',
  COURIER: 'workspace.role.COURIER',
  PREPARATEUR: 'workspace.role.PREPARATEUR',
}

function WorkspaceMark({
  name,
  logo,
  seed,
  sizePx,
}: {
  name: string
  logo?: string | null
  seed: string
  sizePx: number
}) {
  const radius = sizePx >= 28 ? 6 : 5
  if (logo) {
    return (
      <img
        src={logo}
        alt=""
        width={sizePx}
        height={sizePx}
        className="shrink-0 object-cover"
        style={{ width: sizePx, height: sizePx, borderRadius: radius }}
      />
    )
  }
  const initial = name.trim().slice(0, 1).toUpperCase() || '?'
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center font-semibold text-white"
      style={{
        width: sizePx,
        height: sizePx,
        borderRadius: radius,
        backgroundColor: stableLogoColor(seed),
        fontSize: sizePx >= 28 ? 13 : 11,
      }}
    >
      {initial}
    </span>
  )
}

function rowSubline(
  w: WorkspaceRow,
  roleLabel: string,
): string {
  const domain = w.shopDomain?.trim()
  if (domain) return `${roleLabel} · ${domain}`
  return roleLabel
}

/**
 * Sidebar workspace switcher: lists Memberships, switches via
 * POST /auth/switch-workspace (soft remount, no hard reload), and « + Créer un espace ».
 */
export function WorkspaceSwitcher({
  className,
  compact = false,
}: {
  className?: string
  compact?: boolean
}) {
  const { t } = useI18n()
  const { token, user, applySession } = useAuth()
  const qc = useQueryClient()
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [logo, setLogo] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(0)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  const listQ = useQuery({
    queryKey: ['auth', 'workspaces', user?.id, user?.tenantId],
    queryFn: () => fetchWorkspaces(token!),
    enabled: Boolean(token && user?.id),
    staleTime: 60_000,
  })

  const workspaces = listQ.data?.workspaces ?? []
  const active =
    workspaces.find((w) => w.active) ??
    workspaces.find((w) => w.tenantId === user?.tenantId) ??
    workspaces[0] ??
    null

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return workspaces
    return workspaces.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        w.slug.toLowerCase().includes(q) ||
        (w.shopDomain ?? '').toLowerCase().includes(q),
    )
  }, [workspaces, query])

  useEffect(() => {
    if (!open) {
      setQuery('')
      setHighlight(0)
      return
    }
    setHighlight(0)
    // Warm Accueil JS chunk only — no tenant data.
    void import('@/pages/home/HomePage')
    const tmr = window.setTimeout(() => {
      if (workspaces.length > 5) searchRef.current?.focus()
      else listRef.current?.querySelector<HTMLElement>('button[role="option"]')?.focus()
    }, 20)
    return () => window.clearTimeout(tmr)
  }, [open, workspaces.length])

  useEffect(() => {
    setHighlight((h) => Math.min(h, Math.max(0, filtered.length - 1)))
  }, [filtered.length])

  const switchMut = useMutation({
    mutationFn: (row: WorkspaceRow) => switchWorkspace(token!, row.tenantId),
    onSuccess: (res) => applyWorkspaceSwitch(qc, res, applySession),
    onError: (_err, row) => {
      abortWorkspaceSwitchOverlay()
      toast.error(t('workspace.switchError', { name: row.name }))
    },
  })

  const createMut = useMutation({
    mutationFn: () => createWorkspace(token!, { name: name.trim(), logo }),
    onSuccess: (res) => applyWorkspaceSwitch(qc, res, applySession),
    onError: () => {
      abortWorkspaceSwitchOverlay()
      toast.error(t('workspace.createError'))
    },
  })

  // Overlay owns the blocking UI for the whole switch. Do not tie `disabled` to
  // mutation isPending — soft remount can leave a stale pending observer and
  // lock the trigger after the overlay has already cleared.
  const busy = isWorkspaceSwitchInFlight()
  const label = active?.name ?? user?.tenantName ?? t('workspace.switcher')
  const activeLogo = active?.logo ?? user?.tenantLogo
  const roleForClosed =
    (active ? t(ROLE_KEY[active.role]) : null) ||
    (user?.membershipRole ? t(ROLE_KEY[user.membershipRole]) : '')
  // Closed subline: Shopify domain if connected, else the role.
  const closedSub = active?.shopDomain?.trim() || roleForClosed || ''

  function applyLogoFile(file: File) {
    if (file.size > 2_000_000) {
      toast.error(t('workspace.logoHint'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setLogo(reader.result)
    }
    reader.readAsDataURL(file)
  }

  function onSelect(row: WorkspaceRow) {
    if (row.active || busy || isWorkspaceSwitchInFlight()) return
    setOpen(false)
    beginWorkspaceSwitchOverlay({
      tenantId: row.tenantId,
      name: row.name,
      logo: row.logo,
    })
    switchMut.mutate(row)
  }

  function onKeyDownList(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight((h) => Math.min(h + 1, Math.max(0, filtered.length - 1)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => Math.max(h - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const row = filtered[highlight]
      if (row) onSelect(row)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    }
  }

  useEffect(() => {
    if (!open) return
    const el = listRef.current?.querySelector<HTMLElement>(`[data-ws-idx="${highlight}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [highlight, open])

  const trigger = (
    <button
      type="button"
      aria-label={t('workspace.switcher')}
      aria-expanded={open}
      aria-haspopup="listbox"
      disabled={busy}
      className={cn(
        'group outline-none transition-colors',
        'focus-visible:ring-2 focus-visible:ring-white/30',
        compact
          ? 'flex size-10 items-center justify-center rounded-[10px] text-neutral-100 hover:bg-white/[0.07]'
          : 'flex h-auto w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-start text-neutral-100 hover:bg-white/[0.06]',
        className,
      )}
    >
      <WorkspaceMark
        name={label}
        logo={activeLogo}
        seed={active?.tenantId ?? user?.tenantId ?? label}
        sizePx={compact ? 28 : 28}
      />
      {compact ? null : (
        <>
          <span className="min-w-0 flex-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="block truncate text-[14px] font-semibold leading-5 tracking-[-0.01em]">
                  {label}
                </span>
              </TooltipTrigger>
              <TooltipContent side="top">{label}</TooltipContent>
            </Tooltip>
            {closedSub ? (
              <span className="block truncate text-[12px] font-normal leading-4 text-neutral-400">
                {closedSub}
              </span>
            ) : null}
          </span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-neutral-500 group-hover:text-neutral-300" aria-hidden />
        </>
      )}
    </button>
  )

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        {compact ? (
          <RailTooltip label={label}>
            <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          </RailTooltip>
        ) : (
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        )}
        <PopoverContent
          align="start"
          side="bottom"
          sideOffset={8}
          className="w-[min(100vw-2rem,320px)] min-w-[280px] border-surface-border bg-popover p-0 text-popover-foreground shadow-pop"
          onKeyDown={onKeyDownList}
        >
          <div className="border-b border-surface-border px-3 py-2.5">
            <p className="text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
              {t('workspace.switcher')}
            </p>
          </div>
          {workspaces.length > 5 ? (
            <div className="border-b border-surface-border px-2 py-2">
              <Input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('workspace.search')}
                className="h-8 text-[13px]"
                aria-controls={listId}
              />
            </div>
          ) : null}
          <div
            id={listId}
            ref={listRef}
            role="listbox"
            aria-label={t('workspace.switcher')}
            className="max-h-72 overflow-y-auto p-1"
          >
            {filtered.length === 0 ? (
              <p className="px-2 py-3 text-center text-[13px] text-neutral-500">{t('workspace.noMatch')}</p>
            ) : (
              filtered.map((w, idx) => {
                const roleLabel = t(ROLE_KEY[w.role])
                const sub = rowSubline(w, roleLabel)
                const selected = idx === highlight
                return (
                  <button
                    key={w.tenantId}
                    type="button"
                    role="option"
                    aria-selected={w.active}
                    data-ws-idx={idx}
                    disabled={busy}
                    onMouseEnter={() => setHighlight(idx)}
                    onClick={() => onSelect(w)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-start outline-none',
                      selected ? 'bg-neutral-100 dark:bg-white/[0.08]' : 'hover:bg-neutral-50 dark:hover:bg-white/[0.05]',
                    )}
                  >
                    <WorkspaceMark name={w.name} logo={w.logo} seed={w.tenantId} sizePx={24} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium leading-5 text-neutral-900 dark:text-neutral-50">
                        {w.name}
                      </span>
                      <span className="block truncate text-[11px] leading-4 text-neutral-500 dark:text-neutral-400">
                        {sub}
                      </span>
                    </span>
                    {w.active ? (
                      <Check className="size-4 shrink-0 text-primary" aria-hidden />
                    ) : (
                      <span className="size-4 shrink-0" aria-hidden />
                    )}
                  </button>
                )
              })
            )}
          </div>
          <div className="border-t border-surface-border p-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setOpen(false)
                setCreateOpen(true)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[13px] font-medium text-neutral-700 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-white/[0.05]"
            >
              <span>{t('workspace.create')}</span>
            </button>
          </div>
        </PopoverContent>
      </Popover>

      <Modal
        open={createOpen}
        onOpenChange={(next) => {
          setCreateOpen(next)
          if (!next) {
            setName('')
            setLogo(null)
          }
        }}
      >
        <ModalContent size="sm">
          <ModalHeader
            icon={<Building2 className="size-4" strokeWidth={2} />}
            title={t('workspace.createTitle')}
            description={t('workspace.createDesc')}
            onClose={() => setCreateOpen(false)}
          />
          <ModalBody>
            <div>
              <ModalFieldLabel htmlFor="ws-name">{t('workspace.name')}</ModalFieldLabel>
              <Input
                id="ws-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('workspace.namePlaceholder')}
                autoFocus
              />
            </div>
            <div>
              <ModalFieldLabel optional optionalLabel={t('workspace.logoOptional')}>
                {t('workspace.logo')}
              </ModalFieldLabel>
              <Dropzone
                title={t('workspace.logoPick')}
                hint={t('workspace.logoHint')}
                maxBytes={2_000_000}
                value={
                  logo
                    ? { kind: 'url', url: logo }
                    : null
                }
                onChange={(next) => {
                  if (!next) {
                    setLogo(null)
                    return
                  }
                  if (next.kind === 'url') {
                    setLogo(next.url)
                    return
                  }
                  applyLogoFile(next.file)
                }}
              />
            </div>
          </ModalBody>
          <ModalFooter
            cancelLabel={t('workspace.createCancel')}
            onCancel={() => setCreateOpen(false)}
            confirmLabel={busy ? t('workspace.switching') : t('workspace.createSubmit')}
            confirmDisabled={busy || name.trim().length < 2}
            confirmLoading={busy}
            onConfirm={() => {
              const trimmed = name.trim()
              beginWorkspaceSwitchOverlay({
                tenantId: 'creating',
                name: trimmed,
                logo,
              })
              createMut.mutate()
            }}
          />
        </ModalContent>
      </Modal>
    </>
  )
}
