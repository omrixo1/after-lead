import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { useState } from 'react'

import { toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  createWorkspace,
  fetchWorkspaces,
  switchWorkspace,
  type WorkspaceRow,
} from '@/lib/workspace-api'
import { applyWorkspaceSwitch } from '@/lib/workspace-switch'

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
  size = 'size-5',
}: {
  name: string
  logo?: string | null
  size?: string
}) {
  if (logo) {
    return <img src={logo} alt="" className={cn(size, 'shrink-0 rounded-sm object-cover')} />
  }
  const initial = name.trim().slice(0, 1).toUpperCase() || '?'
  return (
    <span
      aria-hidden
      className={cn(
        size,
        'inline-flex shrink-0 items-center justify-center rounded-sm bg-[var(--brand-orange)] text-[10px] font-semibold text-white',
      )}
    >
      {initial}
    </span>
  )
}

/**
 * Sidebar workspace switcher: lists Memberships, switches via
 * POST /auth/switch-workspace (full client wipe + hard nav), and « + Créer un espace ».
 */
export function WorkspaceSwitcher({
  className,
  compact = false,
}: {
  className?: string
  compact?: boolean
}) {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [logo, setLogo] = useState<string | null>(null)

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

  const switchMut = useMutation({
    mutationFn: (tenantId: string) => switchWorkspace(token!, tenantId),
    onSuccess: (res) => applyWorkspaceSwitch(qc, res),
    onError: () => toast.error(t('workspace.switchError')),
  })

  const createMut = useMutation({
    mutationFn: () => createWorkspace(token!, { name: name.trim(), logo }),
    onSuccess: (res) => applyWorkspaceSwitch(qc, res),
    onError: () => toast.error(t('workspace.createError')),
  })

  const busy = switchMut.isPending || createMut.isPending
  const label = active?.name ?? user?.tenantName ?? t('workspace.switcher')

  function onPickLogo(file: File | null) {
    if (!file) {
      setLogo(null)
      return
    }
    if (file.size > 1_000_000) {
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
    if (row.active || busy) return
    setOpen(false)
    switchMut.mutate(row.tenantId)
  }

  const triggerClass = cn(
    compact
      ? 'size-10 justify-center rounded-[10px] bg-white/[0.04] p-0 text-neutral-100 ring-1 ring-white/10 hover:bg-white/[0.07]'
      : 'h-9 w-full justify-start gap-1.5 rounded-[8px] bg-white/[0.04] px-2 text-[13px] font-[550] text-neutral-100 ring-1 ring-white/10 hover:bg-white/[0.07] hover:text-white',
    className,
  )

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={t('workspace.switcher')}
            className={triggerClass}
            disabled={busy}
          >
            <WorkspaceMark name={label} logo={active?.logo ?? user?.tenantLogo} size={compact ? 'size-5' : 'size-5'} />
            {compact ? null : (
              <>
                <span className="min-w-0 flex-1 truncate text-start">{label}</span>
                <ChevronDown className="size-3.5 shrink-0 opacity-60" />
              </>
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="w-72 border-white/10 bg-[#1c1c1c] text-neutral-100"
          side="bottom"
        >
          <DropdownMenuLabel className="text-xs font-normal text-neutral-500">
            {t('workspace.switcher')}
          </DropdownMenuLabel>
          {workspaces.map((w) => (
            <DropdownMenuItem
              key={w.tenantId}
              disabled={busy}
              onSelect={(e) => {
                e.preventDefault()
                onSelect(w)
              }}
              className="gap-2"
            >
              {w.active ? <Check className="size-3.5" /> : <span className="size-3.5" aria-hidden />}
              <WorkspaceMark name={w.name} logo={w.logo} size="size-4" />
              <span className="min-w-0 flex-1 truncate">
                <span className="block truncate font-medium">{w.name}</span>
                <span className="block text-[11px] text-neutral-500">{t(ROLE_KEY[w.role])}</span>
              </span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={busy}
            onSelect={(e) => {
              e.preventDefault()
              setOpen(false)
              setCreateOpen(true)
            }}
            className="gap-2"
          >
            <Plus className="size-3.5" />
            <span>{t('workspace.create')}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('workspace.createTitle')}</DialogTitle>
            <DialogDescription>{t('workspace.createDesc')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-1">
            <label className="flex flex-col gap-1.5 text-[13px]">
              <span className="font-medium text-neutral-700 dark:text-neutral-200">{t('workspace.name')}</span>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('workspace.namePlaceholder')}
                autoFocus
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px]">
              <span className="font-medium text-neutral-700 dark:text-neutral-200">{t('workspace.logo')}</span>
              <Input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => onPickLogo(e.target.files?.[0] ?? null)}
              />
              <span className="text-[11px] text-neutral-500">{t('workspace.logoHint')}</span>
              {logo ? (
                <img src={logo} alt="" className="mt-1 size-10 rounded-md object-cover" />
              ) : null}
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)} disabled={busy}>
              {t('workspace.createCancel')}
            </Button>
            <Button
              type="button"
              disabled={busy || name.trim().length < 2}
              onClick={() => createMut.mutate()}
            >
              {busy ? t('workspace.switching') : t('workspace.createSubmit')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
