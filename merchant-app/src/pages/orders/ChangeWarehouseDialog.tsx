import { useEffect, useState } from 'react'
import { AlertTriangle, Check, Warehouse } from 'lucide-react'
import { Skeleton } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import {
  changeOrderWarehouse,
  fetchOrderWarehouseOptions,
  type OrderWarehouseOption,
} from '@/lib/inventory-api'
import {
  SettingsChoiceCard,
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
} from '@/pages/settings/settings-ui'

type Props = {
  open: boolean
  orderId: string | null
  token: string
  onClose: () => void
  onChanged: (warehouseId: string, warehouseName: string) => void
}

export function ChangeWarehouseDialog({ open, orderId, token, onClose, onChanged }: Props) {
  const { t } = useI18n()
  const [options, setOptions] = useState<OrderWarehouseOption[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !orderId || !token) {
      setOptions([])
      setSelectedId(null)
      setError(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    void fetchOrderWarehouseOptions(token, orderId)
      .then((r) => {
        if (cancelled) return
        setOptions(r.options)
        setCurrentId(r.currentWarehouseId)
        const current = r.options.find((o) => o.selected) ?? r.options.find((o) => o.ok)
        setSelectedId(current?.warehouseId ?? null)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : t('changeWarehouse.loadFailed'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, orderId, token, t])

  async function confirm() {
    if (!orderId || !selectedId || selectedId === currentId) {
      onClose()
      return
    }
    const opt = options.find((o) => o.warehouseId === selectedId)
    if (!opt?.ok) {
      setError(t('changeWarehouse.insufficientHere'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await changeOrderWarehouse(token, orderId, selectedId)
      onChanged(selectedId, opt.name)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('changeWarehouse.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <SettingsModalContent size="md">
        <SettingsModalHeader
          icon={<Warehouse className="size-5" />}
          title={t('changeWarehouse.title')}
          description={t('changeWarehouse.desc')}
        />
        <SettingsModalBody className="space-y-3">
          {loading ? (
            <div className="space-y-2" aria-busy>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-14 w-full rounded-xl" />
              ))}
            </div>
          ) : null}
          {!loading && options.length === 0 && !error ? (
            <p className="py-6 text-center text-body-md text-neutral-500">{t('changeWarehouse.none')}</p>
          ) : null}
          {!loading
            ? options.map((o) => {
                const selected = selectedId === o.warehouseId
                const label = `${o.name}${o.isDefault ? t('changeWarehouse.defaultSuffix') : ''}${o.selected ? t('changeWarehouse.currentSuffix') : ''}`
                const desc = o.ok
                  ? t('changeWarehouse.minAvailable', { count: o.available })
                  : o.shortages.length
                    ? t('changeWarehouse.missing', {
                        items: `${o.shortages
                          .slice(0, 2)
                          .map((s) => `${s.title || s.sku || t('changeWarehouse.item')} (${s.available}/${s.need})`)
                          .join(', ')}${o.shortages.length > 2 ? '…' : ''}`,
                      })
                    : t('changeWarehouse.insufficient')
                return (
                  <div key={o.warehouseId} className="space-y-1">
                    <SettingsChoiceCard
                      selected={selected}
                      onSelect={() => setSelectedId(o.warehouseId)}
                      title={label}
                      description={desc}
                      tone={o.ok ? 'default' : 'danger'}
                    />
                    {o.externalLocationMissing ? (
                      <p className="flex items-center gap-1.5 px-1 text-body-xs text-amber-700 dark:text-amber-300">
                        <AlertTriangle className="size-3 shrink-0" />
                        {t('changeWarehouse.locationMissing')}
                      </p>
                    ) : null}
                  </div>
                )
              })
            : null}
          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200"
            >
              {error}
            </p>
          ) : null}
        </SettingsModalBody>
        <SettingsModalFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            className="min-w-[7rem]"
            loading={busy}
            disabled={
              loading ||
              !selectedId ||
              selectedId === currentId ||
              !options.find((o) => o.warehouseId === selectedId)?.ok
            }
            onClick={() => void confirm()}
          >
            <Check className="size-3.5" />
            {t('changeWarehouse.confirm')}
          </Button>
        </SettingsModalFooter>
      </SettingsModalContent>
    </Dialog>
  )
}
