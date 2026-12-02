import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ClipboardCheck } from 'lucide-react'
import { SkeletonForm, toast } from '@afterlead/ui'

import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldHelp,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import {
  applyStockCount,
  fetchStockCountSheet,
  STOCK_COUNT_MOTIVES,
  type StockCountMotive,
  type StockCountSheet,
} from '@/lib/inventory-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { ErrorNote, QtyInput } from '@/pages/wms/handouts/handout-ui'
import { bagKindLabel, errText } from '@/pages/wms/handouts/handout-utils'

export type StockCountTarget = {
  variantId: string
  title: string
  warehouses: Array<{ id: string; name: string }>
  warehouseId: string
}

/**
 * « Compter » : loose units on each shelf location + ready bags per format, typed as counted. The server writes the
 * differences as ADJUST movements; scanned bags (sortie) and units « Chez … » are never part of a count.
 */
export function StockCountDialog(props: { target: StockCountTarget | null; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal open={props.target != null} onOpenChange={(v) => !v && !busy && props.onClose()}>
      <ModalContent size="md">
        {props.target ? (
          <CountBody key={props.target.variantId} {...props} target={props.target} busy={busy} setBusy={setBusy} />
        ) : null}
      </ModalContent>
    </Modal>
  )
}

function CountBody({
  target,
  onClose,
  onDone,
  busy,
  setBusy,
}: {
  target: StockCountTarget
  onClose: () => void
  onDone: () => void
  busy: boolean
  setBusy: (b: boolean) => void
}) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const [warehouseId, setWarehouseId] = useState(target.warehouseId)
  const q = useQuery({
    queryKey: scope
      ? queryKeys.wms.countSheet(scope, warehouseId, target.variantId)
      : ['wms', 'countSheet', 'off', warehouseId, target.variantId],
    queryFn: () => fetchStockCountSheet(token!, warehouseId, target.variantId),
    enabled: Boolean(token && scope && warehouseId),
    staleTime: 0,
  })

  const warehouseField =
    target.warehouses.length > 1 ? (
      <div>
        <ModalFieldLabel>{t('productsUi.count.warehouse')}</ModalFieldLabel>
        <Select value={warehouseId} onValueChange={setWarehouseId} disabled={busy}>
          <SelectTrigger className="h-9 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {target.warehouses.map((w) => (
              <SelectItem key={w.id} value={w.id}>
                {w.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    ) : null

  return (
    <>
      <ModalHeader
        icon={<ClipboardCheck className="size-4" strokeWidth={2} />}
        title={t('productsUi.count.title')}
        description={target.title}
        onClose={onClose}
      />
      {q.isLoading || !q.data ? (
        <>
          <ModalBody>
            {warehouseField}
            {q.error ? <ErrorNote>{errText(q.error, t('common.error'))}</ErrorNote> : <SkeletonForm fields={4} />}
          </ModalBody>
          <ModalFooter cancelLabel={t('common.cancel')} onCancel={onClose} />
        </>
      ) : (
        <CountForm
          key={warehouseId}
          sheet={q.data}
          busy={busy}
          warehouseField={warehouseField}
          onCancel={onClose}
          onSubmit={async (body) => {
            if (!token) return
            setBusy(true)
            try {
              const res = await applyStockCount(token, { warehouseId, variantId: target.variantId, ...body })
              toast.success(t('productsUi.count.done', { n: res.changes.length }))
              onDone()
              onClose()
            } finally {
              setBusy(false)
            }
          }}
        />
      )}
    </>
  )
}

type CountBodyInput = {
  locations: Array<{ locationId: string; counted: number }>
  bags: Array<{ templateId: string; counted: number }>
  motive: StockCountMotive
}

function CountForm({
  sheet,
  busy,
  warehouseField,
  onCancel,
  onSubmit,
}: {
  sheet: StockCountSheet
  busy: boolean
  warehouseField: ReactNode
  onCancel: () => void
  onSubmit: (body: CountBodyInput) => Promise<void>
}) {
  const { t } = useI18n()
  const [loose, setLoose] = useState<Record<string, number>>(() =>
    Object.fromEntries(sheet.locations.map((l) => [l.locationId, l.onHand])),
  )
  const [bags, setBags] = useState<Record<string, number>>(() =>
    Object.fromEntries(sheet.bags.map((b) => [b.templateId, b.parcels])),
  )
  const [motive, setMotive] = useState<StockCountMotive>('inventory')
  const [error, setError] = useState<string | null>(null)

  const looseChanges = sheet.locations
    .filter((l) => (loose[l.locationId] ?? l.onHand) !== l.onHand)
    .map((l) => ({ locationId: l.locationId, counted: loose[l.locationId]! }))
  const bagChanges = sheet.bags
    .filter((b) => (bags[b.templateId] ?? b.parcels) !== b.parcels)
    .map((b) => ({ templateId: b.templateId, counted: bags[b.templateId]! }))
  const invalid =
    sheet.locations.some((l) => (loose[l.locationId] ?? 0) < l.qualityControl + l.damaged) ||
    sheet.bags.some((b) => (bags[b.templateId] ?? 0) < b.reserved)
  const { staging, withPacker } = sheet.outOfCount
  const hasChange = looseChanges.length > 0 || bagChanges.length > 0

  async function submit() {
    setError(null)
    try {
      await onSubmit({ locations: looseChanges, bags: bagChanges, motive })
    } catch (e) {
      setError(errText(e, t('common.error')))
    }
  }

  return (
    <>
      <ModalBody>
        <p className="text-[13px] leading-relaxed text-neutral-500">{t('productsUi.count.description')}</p>
        {warehouseField}
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{t('productsUi.count.loose')}</h3>
          <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
            {sheet.locations.map((l) => {
              const counted = loose[l.locationId] ?? l.onHand
              const blocked = l.qualityControl + l.damaged
              return (
                <CountRow
                  key={l.locationId}
                  label={l.code}
                  system={l.onHand}
                  hint={blocked > 0 ? t('productsUi.count.blocked', { n: blocked }) : null}
                  counted={counted}
                  min={blocked}
                  onChange={(n) => setLoose((prev) => ({ ...prev, [l.locationId]: n }))}
                />
              )
            })}
          </ul>
        </section>
        {sheet.bags.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t('productsUi.count.bags')}</h3>
            <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
              {sheet.bags.map((b) => (
                <CountRow
                  key={b.templateId}
                  label={bagKindLabel(t, b.size) ?? b.name}
                  system={b.parcels}
                  hint={b.reserved > 0 ? t('wmsHandout.stock.cell.reserved', { n: b.reserved }) : null}
                  counted={bags[b.templateId] ?? b.parcels}
                  min={b.reserved}
                  onChange={(n) => setBags((prev) => ({ ...prev, [b.templateId]: n }))}
                />
              ))}
            </ul>
          </section>
        ) : null}
        {staging + withPacker > 0 ? (
          <p className="text-xs text-muted-foreground">{t('productsUi.count.outOfCount', { staging, withPacker })}</p>
        ) : null}
        <div>
          <ModalFieldLabel>{t('productsUi.count.motive')}</ModalFieldLabel>
          <Select value={motive} onValueChange={(v) => setMotive(v as StockCountMotive)}>
            <SelectTrigger className="h-9 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STOCK_COUNT_MOTIVES.map((m) => (
                <SelectItem key={m} value={m}>
                  {t(`productsUi.count.motive.${m}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {error ? <ModalFieldHelp error>{error}</ModalFieldHelp> : null}
      </ModalBody>
      <ModalFooter
        cancelLabel={t('common.cancel')}
        onCancel={onCancel}
        confirmLabel={hasChange ? t('productsUi.count.submit') : t('productsUi.count.noChange')}
        confirmDisabled={busy || invalid || !hasChange}
        confirmLoading={busy}
        onConfirm={() => void submit()}
      />
    </>
  )
}

function CountRow({
  label,
  system,
  hint,
  counted,
  min,
  onChange,
}: {
  label: string
  system: number
  hint: string | null
  counted: number
  min: number
  onChange: (n: number) => void
}) {
  const { t } = useI18n()
  const diff = counted - system
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">
          {t('productsUi.count.system', { n: system })}
          {hint ? ` · ${hint}` : null}
        </p>
      </div>
      <span
        className={cn(
          'w-14 text-end text-xs font-semibold tabular-nums',
          diff > 0 ? 'text-emerald-700 dark:text-emerald-400' : diff < 0 ? 'text-red-600 dark:text-red-400' : 'text-neutral-400',
        )}
        aria-label={t('productsUi.count.diff')}
      >
        {diff > 0 ? `+${diff}` : diff}
      </span>
      <QtyInput label={label} value={counted} min={0} invalid={counted < min} onChange={onChange} />
    </li>
  )
}
