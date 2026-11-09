import { useEffect, useState } from 'react'
import { AlertTriangle, Check, Loader2, Warehouse } from 'lucide-react'

import { Dialog } from '@/components/ui/dialog'
import {
  changeOrderWarehouse,
  fetchOrderWarehouseOptions,
  type OrderWarehouseOption,
} from '@/lib/inventory-api'
import { cn } from '@/lib/utils'
import {
  SettingsChoiceCard,
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
  sx,
} from '@/pages/settings/settings-ui'

type Props = {
  open: boolean
  orderId: string | null
  token: string
  onClose: () => void
  onChanged: (warehouseId: string, warehouseName: string) => void
}

export function ChangeWarehouseDialog({ open, orderId, token, onClose, onChanged }: Props) {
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
        if (!cancelled) setError(e instanceof Error ? e.message : 'Impossible de charger les entrepôts')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, orderId, token])

  async function confirm() {
    if (!orderId || !selectedId || selectedId === currentId) {
      onClose()
      return
    }
    const opt = options.find((o) => o.warehouseId === selectedId)
    if (!opt?.ok) {
      setError('Stock insuffisant sur cet entrepôt pour cette commande.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await changeOrderWarehouse(token, orderId, selectedId)
      onChanged(selectedId, opt.name)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Changement d’entrepôt impossible')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <SettingsModalContent size="md">
        <SettingsModalHeader
          icon={<Warehouse className="size-5" />}
          title="Changer d’entrepôt"
          description="Libère la réservation actuelle puis réserve le stock sur l’entrepôt choisi."
        />
        <SettingsModalBody className="space-y-3">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-neutral-500">
              <Loader2 className="size-4 animate-spin" />
              Chargement des disponibilités…
            </div>
          ) : null}
          {!loading && options.length === 0 && !error ? (
            <p className="py-6 text-center text-[13px] text-neutral-500">Aucun entrepôt actif.</p>
          ) : null}
          {!loading
            ? options.map((o) => {
                const selected = selectedId === o.warehouseId
                const label = `${o.name}${o.isDefault ? ' (défaut)' : ''}${o.selected ? ' — actuel' : ''}`
                const desc = o.ok
                  ? `Dispo. min. lignes : ${o.available}`
                  : o.shortages.length
                    ? `Manque : ${o.shortages
                        .slice(0, 2)
                        .map((s) => `${s.title || s.sku || 'article'} (${s.available}/${s.need})`)
                        .join(', ')}${o.shortages.length > 2 ? '…' : ''}`
                    : 'Stock insuffisant'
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
                      <p className="flex items-center gap-1.5 px-1 text-[11px] text-amber-700 dark:text-amber-300">
                        <AlertTriangle className="size-3 shrink-0" />
                        Emplacement boutique manquant — synchro inventaire canal limitée.
                      </p>
                    ) : null}
                  </div>
                )
              })
            : null}
          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200"
            >
              {error}
            </p>
          ) : null}
        </SettingsModalBody>
        <SettingsModalFooter>
          <button type="button" className={sx.btnSecondary} disabled={busy} onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className={cn(sx.btnPrimary, 'min-w-[7rem]')}
            disabled={
              busy ||
              loading ||
              !selectedId ||
              selectedId === currentId ||
              !options.find((o) => o.warehouseId === selectedId)?.ok
            }
            onClick={() => void confirm()}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
            Confirmer
          </button>
        </SettingsModalFooter>
      </SettingsModalContent>
    </Dialog>
  )
}
