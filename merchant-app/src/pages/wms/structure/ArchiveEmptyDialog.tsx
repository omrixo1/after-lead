import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { toast } from '@afterlead/ui'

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
import { archiveEmptyUnorganized } from '@/lib/wms-structure-api'

import { structureErrorMessage } from './structure-utils'

const SHOW_CODES = 12

/** Dry run first (what would be archived / what stays), then confirm. */
export function ArchiveEmptyDialog({
  open,
  onOpenChange,
  warehouseId,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  warehouseId: string
  onDone: () => Promise<void>
}) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const check = useQuery({
    queryKey: scope ? queryKeys.wms.archivePreview(scope, warehouseId) : ['wms', 'archivePreview', 'disabled'],
    queryFn: () => archiveEmptyUnorganized(token!, warehouseId, true),
    enabled: Boolean(open && token && scope),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  const data = open && !check.isFetching ? check.data : undefined
  const n = data?.archivable.length ?? 0

  const confirm = async () => {
    if (!token || !n) return
    setBusy(true)
    try {
      const r = await archiveEmptyUnorganized(token, warehouseId, false)
      toast.success(t('wms.shelves.archive.done', { n: r.archived }))
      await onDone()
      onOpenChange(false)
    } catch (e) {
      toast.error(structureErrorMessage(e, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('wms.shelves.archive.title')}</DialogTitle>
          <DialogDescription>
            {!data
              ? t('wms.shelves.archive.checking')
              : n
                ? t('wms.shelves.archive.body', { n })
                : t('wms.shelves.archive.none')}
          </DialogDescription>
        </DialogHeader>
        {!data ? (
          <div className="flex justify-center py-4">
            <Loader2 className="size-5 animate-spin text-neutral-400" />
          </div>
        ) : (
          <div className="space-y-3">
            {n ? (
              <div dir="ltr" className="flex max-h-36 flex-wrap content-start gap-1.5 overflow-y-auto">
                {data.archivable.slice(0, SHOW_CODES).map((a) => (
                  <span
                    key={a.locationId}
                    className="rounded-md bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-white/[0.06]"
                  >
                    {a.code}
                  </span>
                ))}
                {n > SHOW_CODES ? (
                  <span className="px-1 text-[11px] text-neutral-500">+{n - SHOW_CODES}</span>
                ) : null}
              </div>
            ) : null}
            {data.blocked.length ? (
              <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-[13px] text-amber-900 dark:text-amber-100">
                {t('wms.shelves.archive.blocked', { n: data.blocked.length })}
              </p>
            ) : null}
          </div>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button variant="destructive" loading={busy} disabled={!n || busy} onClick={() => void confirm()}>
            {t('wms.shelves.archive.confirm', { n })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
