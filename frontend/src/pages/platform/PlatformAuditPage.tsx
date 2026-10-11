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
import { ApiError } from '@/lib/api'
import { listPlatformAuditLogs, type AuditLogRow } from '@/lib/platform-admin-api'

export function PlatformAuditPage() {
  const { token, user } = useAuth()
  const allowed = hasPlatformPermission(user, 'AUDIT_READ')
  const [items, setItems] = useState<AuditLogRow[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [actorUserId, setActorUserId] = useState('')
  const [action, setAction] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [error, setError] = useState<string | null>(null)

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
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Journal indisponible.')
      })
    return () => {
      cancelled = true
    }
  }, [token, allowed, page, actorUserId, action, from, to])

  if (!allowed) {
    return (
      <section className="mx-auto max-w-lg px-6 py-16">
        <h1 className="text-2xl font-semibold">Journal</h1>
        <p className="mt-2 text-sm text-muted-foreground">Vous n’avez pas le droit de lire le journal.</p>
      </section>
    )
  }

  return (
    <section className="px-6 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Journal</h1>
      <div className="mt-4 grid gap-2 sm:grid-cols-4">
        <Input placeholder="ID acteur" value={actorUserId} onChange={(event) => { setPage(1); setActorUserId(event.target.value) }} />
        <Input placeholder="Action" value={action} onChange={(event) => { setPage(1); setAction(event.target.value) }} />
        <Input type="datetime-local" value={from} onChange={(event) => { setPage(1); setFrom(event.target.value) }} />
        <Input type="datetime-local" value={to} onChange={(event) => { setPage(1); setTo(event.target.value) }} />
      </div>
      {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
      <div className="mt-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Acteur</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Cible</TableHead>
              <TableHead>IP</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{new Date(row.createdAt).toLocaleString('fr-FR')}</TableCell>
                <TableCell>{row.actor?.email || row.actorUserId || '—'}</TableCell>
                <TableCell>{row.action}</TableCell>
                <TableCell>{[row.targetType, row.targetId].filter(Boolean).join(' · ') || '—'}</TableCell>
                <TableCell>{row.ip || '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="mt-4 flex items-center gap-3 text-sm">
        <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>
          Précédent
        </Button>
        <span>
          Page {page} · {total} lignes
        </span>
        <Button type="button" variant="outline" disabled={page * 25 >= total} onClick={() => setPage((current) => current + 1)}>
          Suivant
        </Button>
      </div>
    </section>
  )
}
