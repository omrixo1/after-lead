import { useEffect, useState } from 'react'

import { hasPlatformPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { AuditTableSkeleton } from '@/components/platform/platform-skeletons'
import { ApiError } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { listPlatformAuditLogs, type AuditLogRow } from '@/lib/platform-admin-api'

export function PlatformAuditPage() {
  const { token, user } = useAuth()
  const { t, formatDate } = useI18n()
  const allowed = hasPlatformPermission(user, 'AUDIT_READ')
  const [items, setItems] = useState<AuditLogRow[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [actorUserId, setActorUserId] = useState('')
  const [action, setAction] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!token || !allowed) return
    let cancelled = false
    listPlatformAuditLogs(token, {
      page,
      actorUserId: actorUserId.trim() || undefined,
      action: action.trim() || undefined,
      from: from ? new Date(from).toISOString() : undefined,
      to: to ? new Date(to).toISOString() : undefined,
    })
      .then((result) => {
        if (cancelled) return
        setItems(result.items)
        setTotal(result.total)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : t('audit.unavailable'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, allowed, page, actorUserId, action, from, to, t])

  if (!allowed) {
    return (
      <section className="mx-auto max-w-lg px-6 py-16">
        <p className="text-sm text-muted-foreground">{t('audit.forbidden')}</p>
      </section>
    )
  }

  return (
    <section className="px-6 py-8">
      <div className="grid gap-2 sm:grid-cols-4">
        <Input placeholder={t('audit.actor')} value={actorUserId} onChange={(event) => { setLoading(true); setPage(1); setActorUserId(event.target.value) }} />
        <Input placeholder={t('audit.action')} value={action} onChange={(event) => { setLoading(true); setPage(1); setAction(event.target.value) }} />
        <Input type="datetime-local" value={from} onChange={(event) => { setLoading(true); setPage(1); setFrom(event.target.value) }} />
        <Input type="datetime-local" value={to} onChange={(event) => { setLoading(true); setPage(1); setTo(event.target.value) }} />
      </div>
      {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
      <div className="mt-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('audit.date')}</TableHead>
              <TableHead>{t('audit.actorCol')}</TableHead>
              <TableHead>{t('audit.action')}</TableHead>
              <TableHead>{t('audit.target')}</TableHead>
              <TableHead>{t('audit.ip')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <AuditTableSkeleton />
            ) : (
              items.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{formatDate(row.createdAt)}</TableCell>
                  <TableCell>{row.actor?.email || row.actorUserId || '—'}</TableCell>
                  <TableCell>{row.action}</TableCell>
                  <TableCell>{[row.targetType, row.targetId].filter(Boolean).join(' · ') || '—'}</TableCell>
                  <TableCell>{row.ip || '—'}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <div className="mt-4 flex items-center gap-3 text-sm">
        <Button type="button" variant="outline" disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage((current) => current - 1) }}>
          {t('common.previous')}
        </Button>
        <span>
          {t('audit.page', { page, total })}
        </span>
        <Button type="button" variant="outline" disabled={page * 25 >= total || loading} onClick={() => { setLoading(true); setPage((current) => current + 1) }}>
          {t('common.next')}
        </Button>
      </div>
    </section>
  )
}
