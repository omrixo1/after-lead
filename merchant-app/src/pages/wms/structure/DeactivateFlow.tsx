import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowRightLeft, Ban } from 'lucide-react'
import { ConfirmDialog, toast, Spinner } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  checkStructureDeactivate,
  deactivateStructure,
  type DeactivateScope,
  type RemovalConflict,
} from '@/lib/wms-structure-api'

import { structureErrorMessage } from './structure-utils'

export type DeactivateRequest = { scope: DeactivateScope; label: string } | null

function moveLink(c: RemovalConflict) {
  const p = c.products[0]
  const qs = new URLSearchParams({ from: c.code })
  if (p?.sku && c.products.length === 1) {
    qs.set('sku', p.sku)
    qs.set('qty', String(p.onHand))
  }
  return `/app/wms/move?${qs.toString()}`
}

/**
 * Deactivate a zone / aisle / rack / level / bin. Checked first: bins holding stock
 * (or reserved / in open tasks) block it and are listed with a "Move stock" shortcut.
 */
export function DeactivateFlow({
  warehouseId,
  request,
  onClose,
  onDone,
}: {
  warehouseId: string
  request: DeactivateRequest
  onClose: () => void
  onDone: () => void
}) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const check = useQuery({
    queryKey: scope
      ? queryKeys.wms.deactivateCheck(scope, warehouseId, request?.scope ?? {})
      : ['wms', 'deactivateCheck', 'disabled'],
    queryFn: () => checkStructureDeactivate(token!, warehouseId, request!.scope),
    enabled: Boolean(request && token && scope),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  const checking = Boolean(request) && check.isFetching
  const result = request && !check.isFetching ? (check.data ?? null) : null

  useEffect(() => {
    if (!request || !check.isError) return
    toast.error(structureErrorMessage(check.error, t))
    onClose()
  }, [request, check.isError, check.error, t, onClose])

  const confirm = async () => {
    if (!request || !token) return
    setBusy(true)
    try {
      const r = await deactivateStructure(token, warehouseId, request.scope)
      toast.success(t('wms.structure.deactivate.done', { n: r.deactivated }))
      onDone()
      onClose()
    } catch (e) {
      toast.error(structureErrorMessage(e, t))
    } finally {
      setBusy(false)
    }
  }

  const blocked = Boolean(result?.conflicts.length)

  if (request && checking) {
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="gap-4 sm:max-w-sm">
          <DialogHeader className="px-5 pt-5">
            <DialogTitle>{t('wms.structure.deactivate.checking')}</DialogTitle>
            <DialogDescription>{t('wms.structure.deactivate.checkingDesc')}</DialogDescription>
          </DialogHeader>
          <div className="px-5 flex justify-center py-6">
            <Spinner className="size-5 text-neutral-400" />
          </div>
        </DialogContent>
      </Dialog>
    )
  }

  if (request && result && blocked) {
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="gap-4 sm:max-w-lg">
          <DialogHeader className="px-5 pt-5">
            <DialogTitle className="flex items-center gap-2">
              <Ban className="size-4 text-rose-600" />
              {t('wms.structure.blocked.title', { label: request.label })}
            </DialogTitle>
            <DialogDescription>
              {t('wms.structure.blocked.body', { n: result.conflicts.length })}
            </DialogDescription>
          </DialogHeader>
          <ul className="mx-5 max-h-80 divide-y divide-neutral-100 overflow-y-auto rounded-lg border border-neutral-200 dark:divide-white/[0.06] dark:border-white/10">
            {result.conflicts.map((c) => (
              <li key={c.locationId} className="flex items-start gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[13px] font-medium">{c.code}</p>
                  <p className="truncate text-[12px] text-neutral-500">
                    {c.products.length
                      ? c.products.map((p) => `${p.sku ?? p.title} × ${p.onHand}`).join(' · ')
                      : t('wms.structure.blocked.openTasks')}
                  </p>
                  {c.reserved > 0 ? (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      {t('wms.structure.blocked.reserved', { n: c.reserved })}
                    </p>
                  ) : null}
                </div>
                {c.onHand > 0 ? (
                  <Button asChild size="sm" variant="secondary">
                    <Link to={moveLink(c)}>
                      <ArrowRightLeft className="size-3.5" />
                      {t('wms.structure.blocked.move')}
                    </Link>
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {t('common.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <ConfirmDialog
      open={Boolean(request && result && !blocked)}
      onOpenChange={(o) => !o && onClose()}
      title={t('wms.structure.deactivate.title', { label: request?.label ?? '' })}
      description={t('wms.structure.deactivate.body', { n: result?.locations ?? 0 })}
      confirmLabel={t('wms.structure.action.deactivate')}
      cancelLabel={t('common.cancel')}
      destructive
      loading={busy}
      onConfirm={() => void confirm()}
    />
  )
}
