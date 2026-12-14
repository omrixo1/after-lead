import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Avatar,
  Badge,
  ConfirmDialog,
  SkeletonBar,
  SkeletonText,
  skeletonRootClass,
  toast,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button as UiButton } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useChannelOptionsQuery } from '@/lib/config-queries'
import { HR_USE_MOCK } from '@/lib/hr-features'
import { formatHrDate } from '@/lib/hr-format'
import { getHrAdapter } from '@/lib/hr-adapter'
import { HR_MOCK_BOUTIQUES } from '@/lib/hr-mock-access'
import type {
  HrAppAccessRole,
  HrEmployee,
  HrInviteAppAccessInput,
  HrLinkableMember,
} from '@/lib/hr-types'
import { HrAccessError } from '@/lib/hr-types'
import { getAppLocale, useI18n, type MessageKey } from '@/lib/i18n'
import { formatRelativeAgoIso } from '@/lib/relative-ago'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

const INVITE_ROLES: Array<Exclude<HrAppAccessRole, 'OWNER'>> = [
  'AGENT',
  'PREPARATEUR',
  'COURIER',
  'TENANT_ADMIN',
]

type AccessPanel = 'idle' | 'link' | 'invite'

function roleKey(role: HrAppAccessRole): MessageKey {
  return `hr.employees.access.role.${role}` as MessageKey
}

function accessErrorMessage(
  err: unknown,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
): string {
  if (err instanceof HrAccessError) {
    if (err.code === 'team.belongsToOtherCompany') return t('hr.employees.access.belongsToOtherCompany')
    if (err.code === 'hr.userAlreadyLinked') return t('hr.employees.access.alreadyLinkedUser')
    return err.message || t('hr.employees.access.error')
  }
  if (err instanceof Error && err.message) return err.message
  return t('hr.employees.access.error')
}

function AccessStatusBadge({ state }: { state: HrEmployee['appAccess']['state'] }) {
  const { t } = useI18n()
  if (state === 'NONE') return null
  const label =
    state === 'LINKED'
      ? t('hr.employees.access.status.ACTIVE')
      : state === 'INVITED'
        ? t('hr.employees.access.status.INVITED')
        : t('hr.employees.access.status.DISABLED')
  const tone =
    state === 'LINKED'
      ? 'bg-success-soft text-success-strong'
      : state === 'INVITED'
        ? 'bg-info-soft text-info-strong'
        : 'bg-surface-secondary text-content-secondary'
  return (
    <span className={cn('inline-flex rounded-full px-2 py-0.5 text-body-xs font-medium', tone)}>
      {label}
    </span>
  )
}

function BrandChips({
  allBrands,
  labels,
}: {
  allBrands: boolean
  labels: string[]
}) {
  const { t } = useI18n()
  if (allBrands) {
    return <span className="text-body-sm text-content-secondary">{t('hr.employees.access.brandsAll')}</span>
  }
  if (labels.length === 0) {
    return <span className="text-body-sm text-content-secondary">—</span>
  }
  return (
    <div className="flex flex-wrap gap-1">
      {labels.map((label) => (
        <Badge key={label} variant="secondary" className="rounded-full font-normal">
          {label}
        </Badge>
      ))}
    </div>
  )
}

function MemberSkeleton() {
  return (
    <div aria-busy="true" className={cn(skeletonRootClass, 'space-y-2')}>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex items-center gap-2 rounded-xl border border-surface-border-subtle p-2">
          <SkeletonBar className="!h-8 !w-8 !rounded-full" />
          <div className="min-w-0 flex-1 space-y-1">
            <SkeletonText className="!h-3 w-2/3" />
            <SkeletonText className="!h-2.5 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function HrEmployeeAccessCard({
  employee,
  editing,
  onStartEdit,
  onCancelEdit,
  onEmployeeChange,
}: {
  employee: HrEmployee | null
  editing: boolean
  onStartEdit: () => void
  onCancelEdit: () => void
  onEmployeeChange: (row: HrEmployee) => void
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const adapter = getHrAdapter(token)
  const access = employee?.appAccess
  const [panel, setPanel] = useState<AccessPanel>('idle')
  const [memberQuery, setMemberQuery] = useState('')
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<Exclude<HrAppAccessRole, 'OWNER'>>('AGENT')
  const [restrictStores, setRestrictStores] = useState(false)
  const [allowedStoreIds, setAllowedStoreIds] = useState<string[]>([])
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmUnlink, setConfirmUnlink] = useState(false)
  const [confirmDisable, setConfirmDisable] = useState(false)

  const boutiquesQ = useChannelOptionsQuery(token, scope)
  const boutiques =
    boutiquesQ.data?.boutiques?.map((b) => ({ id: b.id, name: b.name })) ??
    (HR_USE_MOCK ? HR_MOCK_BOUTIQUES : [])

  const linkableKey =
    scope && editing && (panel === 'link' || (!access?.userId && access?.state !== 'INVITED'))
      ? queryKeys.hr.linkableMembers(scope)
      : null
  const linkableQ = useQuery({
    queryKey: linkableKey ?? ['hr', 'linkableMembers', 'idle'],
    queryFn: () => adapter.listLinkableMembers(),
    enabled: Boolean(linkableKey && employee),
  })

  useEffect(() => {
    if (!editing) {
      setPanel('idle')
      setMemberQuery('')
      setSelectedUserId(null)
      setFormError(null)
      return
    }
    if (!employee) return
    setInviteEmail(employee.email ?? employee.appAccess.email ?? '')
    if (employee.appAccess.state === 'LINKED' || employee.appAccess.state === 'DISABLED') {
      const role = employee.appAccess.role
      setInviteRole(role && role !== 'OWNER' ? role : 'AGENT')
      setRestrictStores(!employee.appAccess.allBrands)
      setAllowedStoreIds([...employee.appAccess.boutiqueIds])
    }
  }, [editing, employee?.id, employee?.appAccess.state])

  const invalidate = () => {
    if (!scope) return
    void qc.invalidateQueries({ queryKey: [...queryKeys.hr.all(scope), 'employees'] })
    void qc.invalidateQueries({ queryKey: queryKeys.hr.linkableMembers(scope) })
  }

  const applyRow = (row: HrEmployee) => {
    onEmployeeChange(row)
    invalidate()
  }

  const linkMutation = useMutation({
    mutationFn: (userId: string) => adapter.linkEmployeeUser(employee!.id, userId),
    onSuccess: (row) => {
      toast.success(t('hr.employees.access.linkedToast'))
      applyRow(row)
      onCancelEdit()
    },
    onError: (err) => setFormError(accessErrorMessage(err, t)),
  })

  const inviteMutation = useMutation({
    mutationFn: (input: HrInviteAppAccessInput) =>
      adapter.inviteEmployeeAppAccess(employee!.id, input),
    onSuccess: (row) => {
      if (HR_USE_MOCK) toast.info(t('hr.employees.access.demoToast'))
      else toast.success(t('hr.employees.access.invitedOn', { date: formatHrDate(row.appAccess.invitedAt ?? '') }))
      applyRow(row)
      onCancelEdit()
    },
    onError: (err) => setFormError(accessErrorMessage(err, t)),
  })

  const resendMutation = useMutation({
    mutationFn: () => adapter.resendEmployeeInvite(employee!.id),
    onSuccess: (row) => {
      if (HR_USE_MOCK) toast.info(t('hr.employees.access.demoToast'))
      else toast.success(t('hr.employees.access.invitedOn', { date: formatHrDate(row.appAccess.invitedAt ?? '') }))
      applyRow(row)
    },
    onError: (err) => toast.error(accessErrorMessage(err, t)),
  })

  const cancelInviteMutation = useMutation({
    mutationFn: () => adapter.cancelEmployeeInvite(employee!.id),
    onSuccess: (row) => {
      toast.success(t('hr.employees.access.inviteCancelledToast'))
      applyRow(row)
      onCancelEdit()
    },
    onError: (err) => toast.error(accessErrorMessage(err, t)),
  })

  const updateMutation = useMutation({
    mutationFn: () =>
      adapter.updateEmployeeAppAccess(employee!.id, {
        role: inviteRole,
        allBrands: inviteRole === 'TENANT_ADMIN' ? true : !restrictStores,
        boutiqueIds: inviteRole === 'TENANT_ADMIN' || !restrictStores ? [] : allowedStoreIds,
      }),
    onSuccess: (row) => {
      toast.success(t('hr.employees.access.updatedToast'))
      applyRow(row)
      onCancelEdit()
    },
    onError: (err) => setFormError(accessErrorMessage(err, t)),
  })

  const unlinkMutation = useMutation({
    mutationFn: () => adapter.unlinkEmployeeUser(employee!.id),
    onSuccess: (row) => {
      toast.success(t('hr.employees.access.unlinkedToast'))
      applyRow(row)
      setConfirmUnlink(false)
      onCancelEdit()
    },
    onError: (err) => toast.error(accessErrorMessage(err, t)),
  })

  const disableMutation = useMutation({
    mutationFn: () => adapter.disableEmployeeAppAccess(employee!.id),
    onSuccess: (row) => {
      toast.success(t('hr.employees.access.disabledToast'))
      applyRow(row)
      setConfirmDisable(false)
      onCancelEdit()
    },
    onError: (err) => toast.error(accessErrorMessage(err, t)),
  })

  const filteredMembers = useMemo(() => {
    const list = linkableQ.data ?? []
    const q = memberQuery.trim().toLowerCase()
    if (!q) return list
    return list.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q),
    )
  }, [linkableQ.data, memberQuery])

  const editLink =
    employee && !editing ? (
      <button
        type="button"
        className="text-body-xs font-medium text-content-secondary underline-offset-2 hover:text-content hover:underline"
        onClick={onStartEdit}
      >
        {t('hr.employees.cardEdit')}
      </button>
    ) : null

  const sendInvite = () => {
    setFormError(null)
    const email = inviteEmail.trim()
    if (!email) {
      setFormError(t('hr.employees.required'))
      return
    }
    if (inviteRole !== 'TENANT_ADMIN' && restrictStores && allowedStoreIds.length === 0) {
      setFormError(t('hr.employees.access.pickBrand'))
      return
    }
    inviteMutation.mutate({
      email,
      role: inviteRole,
      allBrands: inviteRole === 'TENANT_ADMIN' ? true : !restrictStores,
      boutiqueIds: inviteRole === 'TENANT_ADMIN' || !restrictStores ? [] : allowedStoreIds,
    })
  }

  const saveLinked = () => {
    setFormError(null)
    if (inviteRole !== 'TENANT_ADMIN' && restrictStores && allowedStoreIds.length === 0) {
      setFormError(t('hr.employees.access.pickBrand'))
      return
    }
    updateMutation.mutate()
  }

  const brandEditor = (
    <div className="space-y-2">
      <span className="text-body-xs text-content-secondary">{t('hr.employees.access.inviteBrands')}</span>
      {inviteRole === 'TENANT_ADMIN' ? (
        <p className="text-body-sm text-content-secondary">{t('hr.employees.access.brandsAll')}</p>
      ) : (
        <>
          <div className="flex gap-2" role="radiogroup">
            {[
              { value: false, label: t('hr.employees.access.brandsAll') },
              { value: true, label: t('hr.employees.access.brandsSelected') },
            ].map((opt) => (
              <label
                key={String(opt.value)}
                className={cn(
                  'flex flex-1 cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-body-sm',
                  restrictStores === opt.value
                    ? 'border-primary/40 bg-primary/5'
                    : 'border-surface-border-subtle',
                )}
              >
                <input
                  type="radio"
                  className="sr-only"
                  checked={restrictStores === opt.value}
                  onChange={() => setRestrictStores(opt.value)}
                />
                {opt.label}
              </label>
            ))}
          </div>
          {restrictStores ? (
            <div className="space-y-1.5">
              {boutiques.map((store) => {
                const checked = allowedStoreIds.includes(store.id)
                return (
                  <label
                    key={store.id}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-body-sm',
                      checked ? 'border-primary/40 bg-primary/5' : 'border-surface-border-subtle',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                      checked={checked}
                      onChange={(e) =>
                        setAllowedStoreIds(
                          e.target.checked
                            ? [...allowedStoreIds, store.id]
                            : allowedStoreIds.filter((id) => id !== store.id),
                        )
                      }
                    />
                    {store.name}
                  </label>
                )
              })}
            </div>
          ) : null}
        </>
      )}
    </div>
  )

  const roleSelect = (
    <div className="space-y-1.5">
      <span className="text-body-xs text-content-secondary">{t('hr.employees.access.inviteRole')}</span>
      <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as typeof inviteRole)}>
        <SelectTrigger className="h-9 w-full rounded-xl">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {INVITE_ROLES.map((role) => (
            <SelectItem key={role} value={role}>
              {t(roleKey(role))}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  const readLinked = access && (access.state === 'LINKED' || access.state === 'DISABLED') ? (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <Avatar name={access.fullName ?? access.email ?? '?'} src={access.avatarUrl} size="md" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-body-sm font-medium text-content">{access.fullName ?? '—'}</span>
            {access.role ? (
              <Badge variant="secondary" className="rounded-full font-normal">
                {t(roleKey(access.role))}
              </Badge>
            ) : null}
            <AccessStatusBadge state={access.state} />
          </div>
          <p className="truncate text-body-xs text-content-secondary">{access.email ?? '—'}</p>
        </div>
      </div>
      <div className="space-y-1">
        <div className="text-body-xs text-content-secondary">{t('hr.employees.access.inviteBrands')}</div>
        <BrandChips allBrands={access.allBrands} labels={access.boutiqueLabels} />
      </div>
      <div className="text-body-xs text-content-secondary">
        {t('hr.employees.access.lastActive')}
        {': '}
        {access.lastActiveAt
          ? formatRelativeAgoIso(access.lastActiveAt, getAppLocale())
          : t('hr.employees.access.lastActiveNever')}
      </div>
    </div>
  ) : null

  const readInvited = access?.state === 'INVITED' ? (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <AccessStatusBadge state="INVITED" />
        {access.role ? (
          <Badge variant="secondary" className="rounded-full font-normal">
            {t(roleKey(access.role))}
          </Badge>
        ) : null}
      </div>
      <p className="text-body-sm text-content">{access.email}</p>
      <p className="text-body-xs text-content-secondary">
        {t('hr.employees.access.invitedOn', {
          date: access.invitedAt ? formatHrDate(access.invitedAt) : '—',
        })}
      </p>
      <BrandChips allBrands={access.allBrands} labels={access.boutiqueLabels} />
    </div>
  ) : null

  const readNone = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-body-sm text-content-secondary">{t('hr.employees.appNone')}</p>
      {!editing ? (
        <div className="flex flex-wrap gap-2">
          <UiButton
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              onStartEdit()
              setPanel('link')
            }}
          >
            {t('hr.employees.access.linkExisting')}
          </UiButton>
          <UiButton
            type="button"
            size="sm"
            onClick={() => {
              onStartEdit()
              setPanel('invite')
            }}
          >
            {t('hr.employees.appInvite')}
          </UiButton>
        </div>
      ) : null}
    </div>
  )

  const linkPanel = (
    <div className="space-y-3">
      <p className="text-body-sm font-medium text-content">{t('hr.employees.access.linkExisting')}</p>
      <input
        className="h-9 w-full rounded-xl border border-surface-border-subtle bg-card px-3 text-body-sm"
        placeholder={t('hr.employees.access.searchMember')}
        value={memberQuery}
        onChange={(e) => setMemberQuery(e.target.value)}
      />
      {linkableQ.isPending ? (
        <MemberSkeleton />
      ) : filteredMembers.length === 0 ? (
        <p className="text-body-sm text-content-secondary">{t('hr.employees.access.noMembers')}</p>
      ) : (
        <ul className="max-h-48 space-y-1 overflow-y-auto">
          {filteredMembers.map((m: HrLinkableMember) => {
            const selected = selectedUserId === m.userId
            return (
              <li key={m.userId}>
                <button
                  type="button"
                  className={cn(
                    'flex w-full items-center gap-2 rounded-xl border px-2 py-2 text-start',
                    selected ? 'border-primary/40 bg-primary/5' : 'border-surface-border-subtle',
                  )}
                  onClick={() => setSelectedUserId(m.userId)}
                >
                  <Avatar name={m.fullName} src={m.avatarUrl} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body-sm font-medium text-content">
                      {m.fullName}
                    </span>
                    <span className="block truncate text-body-xs text-content-secondary">
                      {m.email} · {t(roleKey(m.role))}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <div className="flex justify-end gap-2">
        <UiButton type="button" size="sm" variant="secondary" onClick={onCancelEdit}>
          {t('hr.employees.cancel')}
        </UiButton>
        <UiButton
          type="button"
          size="sm"
          disabled={!selectedUserId || linkMutation.isPending}
          onClick={() => selectedUserId && linkMutation.mutate(selectedUserId)}
        >
          {t('hr.employees.access.link')}
        </UiButton>
      </div>
    </div>
  )

  const invitePanel = (
    <div className="space-y-3">
      <p className="text-body-sm font-medium text-content">{t('hr.employees.appInvite')}</p>
      <label className="block space-y-1">
        <span className="text-body-xs text-content-secondary">{t('hr.employees.access.inviteEmail')}</span>
        <input
          className="h-9 w-full rounded-xl border border-surface-border-subtle bg-card px-3 text-body-sm"
          type="email"
          value={inviteEmail}
          onChange={(e) => setInviteEmail(e.target.value)}
        />
      </label>
      {roleSelect}
      {brandEditor}
      <div className="flex justify-end gap-2">
        <UiButton type="button" size="sm" variant="secondary" onClick={onCancelEdit}>
          {t('hr.employees.cancel')}
        </UiButton>
        <UiButton
          type="button"
          size="sm"
          disabled={inviteMutation.isPending}
          onClick={sendInvite}
        >
          {t('hr.employees.access.inviteSend')}
        </UiButton>
      </div>
    </div>
  )

  const editLinked = (
    <div className="space-y-3">
      {readLinked}
      {roleSelect}
      {brandEditor}
      <div className="flex flex-wrap gap-2 border-t border-surface-border-subtle pt-3">
        <UiButton
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => setConfirmUnlink(true)}
          disabled={unlinkMutation.isPending}
        >
          {t('hr.employees.access.unlink')}
        </UiButton>
        {access?.state !== 'DISABLED' ? (
          <UiButton
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setConfirmDisable(true)}
            disabled={disableMutation.isPending}
          >
            {t('hr.employees.access.disable')}
          </UiButton>
        ) : null}
        <div className="flex-1" />
        <UiButton type="button" size="sm" variant="secondary" onClick={onCancelEdit}>
          {t('hr.employees.cancel')}
        </UiButton>
        <UiButton
          type="button"
          size="sm"
          disabled={updateMutation.isPending || access?.role === 'OWNER'}
          onClick={saveLinked}
        >
          {t('hr.employees.save')}
        </UiButton>
      </div>
    </div>
  )

  const editInvited = (
    <div className="space-y-3">
      {readInvited}
      <div className="flex flex-wrap gap-2">
        <UiButton
          type="button"
          size="sm"
          variant="secondary"
          disabled={resendMutation.isPending}
          onClick={() => resendMutation.mutate()}
        >
          {t('hr.employees.access.resend')}
        </UiButton>
        <UiButton
          type="button"
          size="sm"
          variant="secondary"
          disabled={cancelInviteMutation.isPending}
          onClick={() => cancelInviteMutation.mutate()}
        >
          {t('hr.employees.access.cancelInvite')}
        </UiButton>
        <div className="flex-1" />
        <UiButton type="button" size="sm" variant="secondary" onClick={onCancelEdit}>
          {t('hr.employees.cancel')}
        </UiButton>
      </div>
    </div>
  )

  let body: ReactNode
  if (!employee) {
    body = readNone
  } else if (editing) {
    if (access?.state === 'LINKED' || access?.state === 'DISABLED') body = editLinked
    else if (access?.state === 'INVITED') body = editInvited
    else if (panel === 'invite') body = invitePanel
    else if (panel === 'link') body = linkPanel
    else {
      body = (
        <div className="space-y-3">
          {readNone}
          <div className="flex flex-wrap gap-2">
            <UiButton type="button" size="sm" variant="secondary" onClick={() => setPanel('link')}>
              {t('hr.employees.access.linkExisting')}
            </UiButton>
            <UiButton type="button" size="sm" onClick={() => setPanel('invite')}>
              {t('hr.employees.appInvite')}
            </UiButton>
            <div className="flex-1" />
            <UiButton type="button" size="sm" variant="secondary" onClick={onCancelEdit}>
              {t('hr.employees.cancel')}
            </UiButton>
          </div>
        </div>
      )
    }
  } else if (access?.state === 'LINKED' || access?.state === 'DISABLED') {
    body = readLinked
  } else if (access?.state === 'INVITED') {
    body = (
      <div className="space-y-3">
        {readInvited}
        <div className="flex flex-wrap gap-2">
          <UiButton
            type="button"
            size="sm"
            variant="secondary"
            disabled={resendMutation.isPending}
            onClick={() => resendMutation.mutate()}
          >
            {t('hr.employees.access.resend')}
          </UiButton>
          <UiButton
            type="button"
            size="sm"
            variant="secondary"
            disabled={cancelInviteMutation.isPending}
            onClick={() => cancelInviteMutation.mutate()}
          >
            {t('hr.employees.access.cancelInvite')}
          </UiButton>
        </div>
      </div>
    )
  } else {
    body = readNone
  }

  return (
    <>
      <section className="rounded-xl border border-surface-border-subtle bg-card p-3.5 shadow-card">
        <header className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-body-sm font-medium text-content">{t('hr.employees.card.access')}</h3>
          {editLink}
        </header>
        {formError ? (
          <p className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-100">
            {formError}
          </p>
        ) : null}
        {body}
      </section>

      <ConfirmDialog
        open={confirmUnlink}
        onOpenChange={setConfirmUnlink}
        title={t('hr.employees.access.unlinkConfirmTitle')}
        description={t('hr.employees.access.unlinkConfirmBody')}
        confirmLabel={t('hr.employees.access.unlink')}
        cancelLabel={t('hr.employees.cancel')}
        loading={unlinkMutation.isPending}
        onConfirm={() => unlinkMutation.mutate()}
      />
      <ConfirmDialog
        open={confirmDisable}
        onOpenChange={setConfirmDisable}
        title={t('hr.employees.access.disableConfirmTitle')}
        description={t('hr.employees.access.disableConfirmBody')}
        confirmLabel={t('hr.employees.access.disable')}
        cancelLabel={t('hr.employees.cancel')}
        loading={disableMutation.isPending}
        destructive
        onConfirm={() => disableMutation.mutate()}
      />
    </>
  )
}

/** Shown after saving status → LEFT when the employee still has active app access. */
export function HrDisableAccessOnLeftDialog({
  open,
  onOpenChange,
  employeeId,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  employeeId: string | null
  onDone: (row: HrEmployee) => void
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const adapter = getHrAdapter(token)

  const mutation = useMutation({
    mutationFn: () => adapter.disableEmployeeAppAccess(employeeId!),
    onSuccess: (row) => {
      toast.success(t('hr.employees.access.disabledToast'))
      if (scope) {
        void qc.invalidateQueries({ queryKey: [...queryKeys.hr.all(scope), 'employees'] })
      }
      onDone(row)
      onOpenChange(false)
    },
    onError: (err) => toast.error(accessErrorMessage(err, t)),
  })

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('hr.employees.access.disableOnLeftTitle')}
      description={t('hr.employees.access.disableOnLeftBody')}
      confirmLabel={t('hr.employees.access.disableOnLeftConfirm')}
      cancelLabel={t('hr.employees.access.disableOnLeftSkip')}
      loading={mutation.isPending}
      destructive
      onConfirm={() => mutation.mutate()}
    />
  )
}
