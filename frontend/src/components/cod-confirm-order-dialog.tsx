import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  ShoppingBag,
  StickyNote,
  Truck,
  UserRound,
  X,
} from 'lucide-react'
import { memo, useEffect, useId, useMemo, useState, type ReactNode } from 'react'

import type { AuthUser } from '@/auth/types'
import type { CodAppSettings, CodPurchaseReasonOption, FulfillmentAppSettings } from '@/lib/app-settings-api'
import {
  buildCodConfirmDraft,
  COD_CLIENT_AVAIL_TIME_SLOTS,
  defaultCodPreparationWarehouseId,
  deliveryOptionToType,
  emptyCodConfirmDraft,
  isCodPreparationWarehouseSelectable,
  type CodConfirmDraft,
  type CodPreparationWarehouseOption,
  type DeliveryUiOption,
} from '@/lib/cod-confirm-draft'
import {
  codDeliveryMethodRowsAtConfirm,
  codConfirmRequiresInternalPrep,
  codConfirmRequiresWarehousePrepAtConfirm,
  intersectDeliveryUiOptions,
  tenantDefersInterneExterneChoiceToPackPick,
  tenantFulfillmentActiveUiOptions,
  tenantFulfillmentModesForCodConfirm,
  type CodDeliveryMethodRowAtConfirm,
} from '@/lib/order-fulfillment-delivery-options'
import { shopifyAddressLines, type CodOrderConfirmation, type ShopifyOrder } from '@/lib/shopify-api'
import { Dialog as DialogPrimitive } from 'radix-ui'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { academySuccessIconTile, academySuccessSolid } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

export type { CodConfirmDraft } from '@/lib/cod-confirm-draft'

export type CodInsufficientStockFailure = {
  sku?: string
  designation: string
  requested: number
  available: number
  availableInBestWarehouse?: number
  warehouses?: Array<{ name: string; available: number }>
  /** Rupture réelle uniquement (pas d’absence de mapping canal). */
  reason?: 'INSUFFICIENT_STOCK'
}

/** Exclut les anciennes réponses « sans mapping » (ne doivent plus être émises par l’API). */
export function isCodRealInsufficientStockFailure(
  f: CodInsufficientStockFailure,
): boolean {
  if (f.reason === 'INSUFFICIENT_STOCK') return true
  const d = f.designation.toLowerCase()
  if (d.includes('sans lien inventaire')) return false
  if (d.includes('liaison inventaire inactive')) return false
  if (d.includes('liaison inventaire manquante')) return false
  if (d.includes('sans type de canal')) return false
  if (d.includes('ne prévoit pas le mode interne')) return false
  if (d.includes('livraison interne indisponible')) return false
  return f.available < f.requested
}

function userCanForceBlacklistConfirm(user: AuthUser | null): boolean {
  if (!user) return false
  if (user.isSuperAdmin) return true
  return user.roles.some((r) => /admin/i.test(r.slug))
}

const STOCK_FAILURE_PREVIEW_MAX = 3

function CodActiveDeliveryMethodsList({
  formId,
  rows,
  warehouseSelect,
  insufficientStock,
  stockPreviewLoading,
  stockFailures,
  saving,
  warehouseSelectionBlocked,
  onSelectDelivery,
}: {
  formId: string
  rows: CodDeliveryMethodRowAtConfirm[]
  warehouseSelect: ReactNode
  insufficientStock: boolean
  stockPreviewLoading: boolean
  stockFailures: CodInsufficientStockFailure[]
  saving: boolean
  warehouseSelectionBlocked: boolean
  onSelectDelivery: (opt: DeliveryUiOption) => void
}) {
  if (rows.length === 0) return null

  const hasSelectable = rows.some((r) => r.selectable)

  return (
    <div className="space-y-2.5">
      <p id={`${formId}-delivery-legend`} className="text-sm font-medium text-foreground">
        Modes de livraison actifs
        {hasSelectable ? (
          <>
            <span className="sr-only"> (obligatoire)</span>
            <span className="text-destructive" aria-hidden>
              {' '}
              *
            </span>
          </>
        ) : null}
      </p>
      <div
        className="flex flex-col gap-2"
        role={hasSelectable ? 'radiogroup' : 'list'}
        aria-labelledby={`${formId}-delivery-legend`}
        aria-required={hasSelectable ? true : undefined}
      >
        {rows.map((row) => {
          const blocked =
            row.selectable && row.showWarehousePrep && row.selected && warehouseSelectionBlocked
          const checking = row.selectable && row.showWarehousePrep && stockPreviewLoading
          const inputType = row.selectable ? 'radio' : 'checkbox'

          return (
            <div
              key={row.option}
              className={cn(
                'rounded-lg border px-3 py-2.5 transition-colors',
                row.selectable
                  ? 'border-border/80 bg-card/60'
                  : 'border-border/50 bg-muted/25 opacity-90',
                blocked &&
                  'border-amber-300/70 bg-gradient-to-r from-amber-50/95 via-amber-50/40 to-transparent dark:border-amber-800/55 dark:from-amber-950/35',
              )}
            >
              <label
                className={cn(
                  'flex cursor-pointer items-start gap-3',
                  !row.selectable && 'cursor-default',
                  blocked && 'cursor-not-allowed',
                  saving && row.selectable && 'cursor-not-allowed opacity-60',
                )}
                title={blocked ? 'Stock insuffisant' : checking ? 'Vérification stock…' : undefined}
              >
                <input
                  type={inputType}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                  name={row.selectable ? `${formId}-delivery-type` : undefined}
                  checked={row.selectable ? row.selected : true}
                  disabled={!row.selectable || blocked || saving}
                  onChange={() => {
                    if (!row.selectable || blocked || saving) return
                    onSelectDelivery(row.option)
                  }}
                  onClick={() => {
                    if (!row.selectable || blocked || saving || row.selected) return
                    onSelectDelivery(row.option)
                  }}
                  aria-label={row.title}
                />
                <span className="min-w-0 flex-1">
                  <span className="text-sm font-medium text-foreground">{row.title}</span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                    {row.hint}
                  </span>
                </span>
                {blocked && insufficientStock ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-400/40 bg-amber-100/80 px-2 py-0.5 text-[10px] font-semibold text-amber-950 dark:border-amber-700/40 dark:bg-amber-950/40 dark:text-amber-100">
                    <AlertTriangle className="size-3 shrink-0" aria-hidden />
                    Rupture
                  </span>
                ) : checking ? (
                  <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground">
                    <Loader2 className="size-3 shrink-0 animate-spin" aria-hidden />
                    Inventaire…
                  </span>
                ) : null}
              </label>
              {row.showWarehousePrep ? (
                <div className="mt-2.5 space-y-2 border-t border-border/50 pt-2.5 pl-7">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                    <span className="text-xs font-medium text-muted-foreground">
                      Entrepôt de préparation
                    </span>
                    {warehouseSelect}
                  </div>
                  {insufficientStock && !stockPreviewLoading ? (
                    <InsufficientStockNotice failures={stockFailures} />
                  ) : null}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function InsufficientStockNotice({ failures }: { failures: CodInsufficientStockFailure[] }) {
  if (failures.length === 0) return null
  const shown = failures.slice(0, STOCK_FAILURE_PREVIEW_MAX)
  const hidden = failures.length - shown.length

  return (
    <div
      className="rounded-md border border-amber-300/55 bg-amber-50/70 px-2.5 py-1.5 text-xs text-amber-950 dark:border-amber-800/45 dark:bg-amber-950/20 dark:text-amber-100"
      role="alert"
    >
      <p className="font-medium leading-snug">Stock insuffisant pour cet entrepôt</p>
      <ul className="mt-1 space-y-0.5 text-[11px] leading-snug text-amber-950/90 dark:text-amber-100/90">
        {shown.map((f, i) => {
          const avail = f.availableInBestWarehouse ?? f.available
          const label = f.sku?.trim() || f.designation.trim() || 'Article'
          return (
            <li key={i} className="truncate" title={f.designation}>
              <span className="font-mono font-medium">{label}</span>
              <span className="text-amber-900/80 dark:text-amber-200/80">
                {' '}
                — {avail}/{f.requested} dispo.
              </span>
            </li>
          )
        })}
      </ul>
      {hidden > 0 ? (
        <p className="mt-1 text-[10px] text-amber-900/75 dark:text-amber-200/75">
          +{hidden} autre{hidden > 1 ? 's' : ''} ligne{hidden > 1 ? 's' : ''}
        </p>
      ) : null}
    </div>
  )
}

export type CodConfirmOrderDialogProps = {
  order: ShopifyOrder | null
  confirmOpenSeq: number
  onOpenChange: (open: boolean) => void
  codSettings: CodAppSettings | null
  /** Pré-calculé côté page pour éviter un derive à chaque rendu du tableau parent. */
  purchaseReasonOptions?: CodPurchaseReasonOption[]
  fulfillmentSettings: FulfillmentAppSettings | null
  /** Options proposées dans la modale (peut exclure interne/externe). */
  codDeliveryUiOptions: DeliveryUiOption[]
  /** Modes actifs du tenant (liste complète). */
  tenantDeliveryUiOptions: DeliveryUiOption[]
  codDeliveryForcedOption: DeliveryUiOption | null
  confirmation: CodOrderConfirmation | undefined
  savingOrderId: number | null
  confirmError: string | null
  confirmInsufficientStock: CodInsufficientStockFailure[] | null
  /** Précontrôle stock à l’ouverture de la modale (API dédiée). */
  stockPreviewLoading?: boolean
  /** Re-précontrôle inventaire quand l’utilisateur change le mode (ex. interne vs externe). */
  onDeliveryModeForStockPreview?: (opt: DeliveryUiOption) => void
  preparationWarehouseOptions?: CodPreparationWarehouseOption[]
  preparationWarehouseLoading?: boolean
  user: AuthUser | null
  codBlacklistWarn: { customerName: string | null; customerPhone: string | null } | null
  onDismissBlacklistWarn: () => void
  onSubmit: (draft: CodConfirmDraft, force: boolean) => void | Promise<void>
}

function CodConfirmOrderDialogInner(props: CodConfirmOrderDialogProps) {
  const {
    order,
    confirmOpenSeq,
    onOpenChange,
    codSettings,
    purchaseReasonOptions: purchaseReasonOptionsProp,
    fulfillmentSettings,
    codDeliveryUiOptions,
    tenantDeliveryUiOptions,
    codDeliveryForcedOption,
    confirmation,
    savingOrderId,
    confirmError,
    confirmInsufficientStock,
    stockPreviewLoading = false,
    onDeliveryModeForStockPreview,
    preparationWarehouseOptions = [],
    preparationWarehouseLoading = false,
    user,
    codBlacklistWarn,
    onDismissBlacklistWarn,
    onSubmit,
  } = props

  const purchaseReasonOptions = purchaseReasonOptionsProp ?? []

  const codConfirmFormId = useId()
  const [draft, setDraft] = useState<CodConfirmDraft>(emptyCodConfirmDraft)

  useEffect(() => {
    if (!order) return
    setDraft(
      buildCodConfirmDraft(
        order,
        confirmation,
        codSettings,
        codDeliveryUiOptions,
        codDeliveryForcedOption,
        [],
      ),
    )
    // confirmOpenSeq : réhydrate à chaque ouverture uniquement (pas quand les entrepôts arrivent).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id, confirmOpenSeq])

  const savingThisOrder = order != null && savingOrderId === order.id
  const realStockFailures = useMemo(
    () =>
      (confirmInsufficientStock ?? []).filter((f) => isCodRealInsufficientStockFailure(f)),
    [confirmInsufficientStock],
  )
  const insufficientStock = realStockFailures.length > 0
  const deferInterneExterneToPackPick = tenantDefersInterneExterneChoiceToPackPick(
    tenantDeliveryUiOptions,
  )
  const settingsFulfillmentModes = useMemo(
    () => tenantFulfillmentActiveUiOptions(fulfillmentSettings),
    [fulfillmentSettings],
  )
  const visibleDeliveryUiOptions = useMemo(() => {
    let opts = codDeliveryUiOptions
    if (deferInterneExterneToPackPick) {
      opts = opts.filter((o) => o !== 'internal' && o !== 'externe')
    }
    return intersectDeliveryUiOptions(
      opts,
      fulfillmentSettings != null ? settingsFulfillmentModes : null,
    )
  }, [codDeliveryUiOptions, deferInterneExterneToPackPick, settingsFulfillmentModes, fulfillmentSettings])
  const selectedDeliveryUi = codDeliveryForcedOption ?? draft.deliveryUiOption
  const isInternalDelivery = codConfirmRequiresInternalPrep(
    selectedDeliveryUi,
    visibleDeliveryUiOptions,
    tenantDeliveryUiOptions,
  )
  const needsWarehousePrep = codConfirmRequiresWarehousePrepAtConfirm(
    selectedDeliveryUi,
    visibleDeliveryUiOptions,
    tenantDeliveryUiOptions,
  )
  const tenantActiveModes = useMemo(
    () => tenantFulfillmentModesForCodConfirm(fulfillmentSettings, tenantDeliveryUiOptions),
    [fulfillmentSettings, tenantDeliveryUiOptions],
  )
  const selectableDeliveryModes = useMemo(() => {
    let opts: DeliveryUiOption[]
    if (codDeliveryForcedOption) {
      opts = [codDeliveryForcedOption]
    } else if (deferInterneExterneToPackPick) {
      opts = visibleDeliveryUiOptions
    } else if (tenantActiveModes.length > 1) {
      opts = tenantActiveModes
    } else {
      opts = visibleDeliveryUiOptions
    }
    return intersectDeliveryUiOptions(
      opts,
      fulfillmentSettings != null ? settingsFulfillmentModes : null,
    )
  }, [
    codDeliveryForcedOption,
    deferInterneExterneToPackPick,
    visibleDeliveryUiOptions,
    tenantActiveModes,
    settingsFulfillmentModes,
    fulfillmentSettings,
  ])
  const deliveryMethodRows = useMemo(
    () =>
      codDeliveryMethodRowsAtConfirm({
        activeModes: tenantActiveModes,
        deferInterneExterneToPackPick,
        codForcedOption: codDeliveryForcedOption,
        selectableModes: selectableDeliveryModes,
        selectedOption: draft.deliveryUiOption,
        tenantDeliveryUiOptions,
      }),
    [
      tenantActiveModes,
      deferInterneExterneToPackPick,
      codDeliveryForcedOption,
      selectableDeliveryModes,
      draft.deliveryUiOption,
      tenantDeliveryUiOptions,
    ],
  )

  function selectDeliveryOption(opt: DeliveryUiOption) {
    setDraft((d) => {
      const t = deliveryOptionToType(opt)
      return {
        ...d,
        deliveryUiOption: opt,
        deliveryType: t,
        ...(t !== 'internal'
          ? {
              deliveryAvailableFrom: '',
              deliveryAvailableTo: '',
              warehouseId: '',
            }
          : {}),
      }
    })
    onDeliveryModeForStockPreview?.(opt)
  }

  useEffect(() => {
    if (!needsWarehousePrep || preparationWarehouseOptions.length === 0) return
    setDraft((d) => {
      const nextId = defaultCodPreparationWarehouseId(
        preparationWarehouseOptions,
        d.warehouseId,
      )
      if (d.warehouseId === nextId) return d
      return { ...d, warehouseId: nextId }
    })
  }, [needsWarehousePrep, preparationWarehouseOptions])
  const missingWarehouse =
    needsWarehousePrep &&
    preparationWarehouseOptions.length > 0 &&
    !draft.warehouseId.trim() &&
    !preparationWarehouseLoading
  const deliverySectionLoading =
    needsWarehousePrep && (stockPreviewLoading || preparationWarehouseLoading)
  const cannotSubmitWarehouseStockBreak = insufficientStock && needsWarehousePrep
  const cannotSubmitWarehouse = missingWarehouse
  const selectedPreparationWarehouse = preparationWarehouseOptions.find(
    (o) => o.warehouseId === draft.warehouseId.trim(),
  )
  const cannotSubmitInsufficientWarehouse =
    needsWarehousePrep &&
    !!selectedPreparationWarehouse &&
    !isCodPreparationWarehouseSelectable(selectedPreparationWarehouse)
  const cannotSubmitWhileDeliveryLoading = deliverySectionLoading
  const orderAddressLines = useMemo(() => {
    if (!order) return []
    const addrOpts = { includeRecipientName: false, includePhone: false } as const
    const ship = shopifyAddressLines(order.shipping_address, addrOpts)
    if (ship.length > 0) return ship
    return shopifyAddressLines(order.billing_address ?? null, addrOpts)
  }, [order])

  const preparationWarehouseSelect = useMemo(() => {
    if (!needsWarehousePrep || stockPreviewLoading) return null
    if (preparationWarehouseLoading) {
      return (
        <span className="inline-flex items-center gap-1 text-muted-foreground" aria-busy="true">
          <Loader2 className="size-3 shrink-0 animate-spin" aria-hidden />
          <span className="sr-only">Chargement des entrepôts</span>
        </span>
      )
    }
    if (preparationWarehouseOptions.length === 0) {
      return (
        <span className="text-[11px] text-amber-900 dark:text-amber-100" role="status">
          Aucun entrepôt configuré
        </span>
      )
    }
    const value = defaultCodPreparationWarehouseId(
      preparationWarehouseOptions,
      draft.warehouseId,
    )
    return (
      <select
        id={`${codConfirmFormId}-warehouse`}
        value={value}
        onChange={(e) => setDraft((d) => ({ ...d, warehouseId: e.target.value }))}
        disabled={savingThisOrder}
        aria-label="Entrepôt de préparation"
        className={cn(
          'h-8 min-w-[9.5rem] max-w-[13rem] shrink-0 rounded-md border border-input bg-background px-2 text-xs shadow-xs outline-none',
          'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40',
          'disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30',
        )}
      >
        {preparationWarehouseOptions.map((o) => {
          const optionDisabled = !isCodPreparationWarehouseSelectable(o)
          return (
            <option key={o.warehouseId} value={o.warehouseId} disabled={optionDisabled}>
              {o.name}
              {o.sufficient
                ? ' — stock disponible'
                : o.fallback
                  ? ' — stock non vérifié'
                  : ' — stock partiel'}
            </option>
          )
        })}
      </select>
    )
  }, [
    needsWarehousePrep,
    stockPreviewLoading,
    preparationWarehouseLoading,
    preparationWarehouseOptions,
    draft.warehouseId,
    codConfirmFormId,
    savingThisOrder,
  ])

  /** Modes avec entrepôt : bascule si rupture confirmée (pas pendant le chargement inventaire). */
  useEffect(() => {
    if (!insufficientStock || deferInterneExterneToPackPick) return
    setDraft((d) => {
      const current = d.deliveryUiOption
      if (current !== 'internal' && current !== 'externe') return d
      const fallback = codDeliveryUiOptions.find((o) => o !== current)
      if (!fallback) {
        return {
          ...d,
          deliveryUiOption: null,
          deliveryType: null,
          deliveryAvailableFrom: '',
          deliveryAvailableTo: '',
        }
      }
      const t = deliveryOptionToType(fallback)
      return {
        ...d,
        deliveryUiOption: fallback,
        deliveryType: t,
        deliveryAvailableFrom: '',
        deliveryAvailableTo: '',
      }
    })
  }, [insufficientStock, codDeliveryUiOptions, deferInterneExterneToPackPick])

  return (
    <>
      <DialogPrimitive.Root
        open={order !== null}
        onOpenChange={(open) => {
          if (!open) onOpenChange(false)
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay
            className={cn(
              'fixed inset-0 z-50 bg-black/50',
              'data-[state=open]:animate-in data-[state=open]:fade-in-0',
              'data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
            )}
          />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className={cn(
              'fixed left-1/2 top-1/2 z-50 grid max-h-[min(90vh,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 gap-0 overflow-y-auto rounded-2xl border border-border bg-card p-0 shadow-xl outline-none ring-1 ring-black/[0.04] dark:ring-white/10',
              'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-75',
              'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-75',
            )}
          >
            {!order ? null : (
            <>
            <div className="flex items-start justify-between gap-3 border-b border-border bg-muted/25 px-6 pb-4 pt-5 dark:bg-muted/15">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div
                  className={cn(
                    'flex size-11 shrink-0 items-center justify-center rounded-xl shadow-inner',
                    academySuccessIconTile,
                  )}
                  aria-hidden
                >
                  <CheckCircle2 className="size-5" />
                </div>
                <div className="min-w-0 space-y-1.5 pt-0.5">
                  <DialogPrimitive.Title className="text-lg font-semibold leading-snug tracking-tight text-foreground">
                    Confirmer la commande
                  </DialogPrimitive.Title>
                  {order ? (
                    <p className="text-xs text-muted-foreground">
                      Commande{' '}
                      <span className="rounded-md bg-background/90 px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground ring-1 ring-black/[0.06] dark:bg-background dark:ring-white/10">
                        {order.name}
                      </span>
                    </p>
                  ) : null}
                </div>
              </div>
              <DialogPrimitive.Close asChild>
                <Button type="button" variant="ghost" size="icon-sm" className="-mr-1 shrink-0" aria-label="Fermer">
                  <X className="size-4" aria-hidden />
                </Button>
              </DialogPrimitive.Close>
            </div>

            <div className="space-y-5 px-6 pb-2 pt-5">
              {order.risky_customer ? (
                <p
                  className="rounded-lg border border-amber-200/80 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
                  role="status"
                >
                  Client à risque (retours ou annulations fréquents) — confirmation possible, à vérifier.
                </p>
              ) : null}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <UserRound className="size-3.5 opacity-80" aria-hidden />
                  Coordonnées client
                </div>
                <div className="space-y-3 rounded-xl border border-border/80 bg-muted/20 p-4 dark:bg-muted/10">
                  <div className="space-y-1.5">
                    <label htmlFor={`${codConfirmFormId}-name`} className="text-sm font-medium text-foreground">
                      Nom client
                    </label>
                    <Input
                      id={`${codConfirmFormId}-name`}
                      value={draft.customerName}
                      onChange={(e) => setDraft((d) => ({ ...d, customerName: e.target.value }))}
                      className="h-10 bg-card"
                      autoComplete="name"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor={`${codConfirmFormId}-phone`} className="text-sm font-medium text-foreground">
                      Téléphone principal
                    </label>
                    <Input
                      id={`${codConfirmFormId}-phone`}
                      value={draft.customerPhone}
                      onChange={(e) => setDraft((d) => ({ ...d, customerPhone: e.target.value }))}
                      className="h-10 bg-card"
                      inputMode="tel"
                      autoComplete="tel"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor={`${codConfirmFormId}-phone2`} className="text-sm font-medium text-foreground">
                      Téléphone secondaire
                    </label>
                    <Input
                      id={`${codConfirmFormId}-phone2`}
                      value={draft.secondaryPhone}
                      onChange={(e) => setDraft((d) => ({ ...d, secondaryPhone: e.target.value }))}
                      className="h-10 bg-card"
                      inputMode="tel"
                      placeholder="Optionnel"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-sm font-medium text-foreground">Adresse (commande)</p>
                    <div
                      className="rounded-lg border border-input/80 bg-muted/30 px-3 py-2.5 text-sm leading-snug text-foreground dark:bg-muted/20"
                      aria-label="Adresse issue de la commande Shopify"
                    >
                      {orderAddressLines.length > 0 ? (
                        orderAddressLines.map((line, i) => (
                          <p key={i} className={i > 0 ? 'mt-0.5' : undefined}>
                            {line}
                          </p>
                        ))
                      ) : (
                        <p className="text-muted-foreground">Aucune adresse sur la commande</p>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor={`${codConfirmFormId}-addr2`} className="text-sm font-medium text-foreground">
                      Adresse (ligne 2)
                    </label>
                    <Input
                      id={`${codConfirmFormId}-addr2`}
                      value={draft.addressLine2}
                      onChange={(e) => setDraft((d) => ({ ...d, addressLine2: e.target.value }))}
                      className="h-10 bg-card"
                      placeholder="Étage, résidence, précision…"
                    />
                  </div>
                </div>
              </div>

              {purchaseReasonOptions.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <ShoppingBag className="size-3.5 opacity-80" aria-hidden />
                    Motif d’achat
                  </div>
                  <div className="space-y-3 rounded-xl border border-border/80 bg-muted/20 p-4 dark:bg-muted/10">
                    <div className="space-y-1.5">
                      <label
                        htmlFor={`${codConfirmFormId}-purchase-reason`}
                        className="text-sm font-medium text-foreground"
                      >
                        Pourquoi le client achète{' '}
                        <span className="font-normal text-muted-foreground">(optionnel)</span>
                      </label>
                      <select
                        id={`${codConfirmFormId}-purchase-reason`}
                        value={draft.purchaseReasonId}
                        onChange={(e) => setDraft((d) => ({ ...d, purchaseReasonId: e.target.value }))}
                        className={cn(
                          'h-10 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-xs outline-none',
                          'focus-visible:ring-2 focus-visible:ring-ring/40',
                        )}
                      >
                        <option value="">Choisir un motif…</option>
                        {purchaseReasonOptions.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="space-y-3">
                <div className="flex min-h-[1.25rem] flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <Truck className="size-3.5 opacity-80" aria-hidden />
                    Livraison
                  </span>
                  {stockPreviewLoading ? (
                    <span className="inline-flex items-center gap-1.5 font-normal normal-case tracking-normal">
                      <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden />
                      <span className="text-muted-foreground">Inventaire…</span>
                    </span>
                  ) : null}
                </div>
                <div className="space-y-3 rounded-xl border border-border/80 bg-muted/20 p-4 dark:bg-muted/10">
                  {tenantActiveModes.length === 0 ? (
                    <p className="text-sm text-destructive" role="alert">
                      Configurez un mode de livraison dans Paramètres → Fulfillment.
                    </p>
                  ) : (
                    <CodActiveDeliveryMethodsList
                      formId={codConfirmFormId}
                      rows={deliveryMethodRows}
                      warehouseSelect={preparationWarehouseSelect}
                      insufficientStock={insufficientStock}
                      stockPreviewLoading={stockPreviewLoading}
                      stockFailures={realStockFailures}
                      saving={savingThisOrder}
                      warehouseSelectionBlocked={insufficientStock}
                      onSelectDelivery={selectDeliveryOption}
                    />
                  )}
                </div>
                {isInternalDelivery && !stockPreviewLoading ? (
                  <div className="rounded-lg border border-border/80 bg-muted/15 px-3 py-2 dark:bg-muted/10">
                    <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        <Clock className="size-3 shrink-0 opacity-80" aria-hidden />
                        <span>Créneau client</span>
                      </div>
                      <span className="text-[11px] font-normal normal-case tracking-normal text-muted-foreground">
                        Optionnel
                      </span>
                    </div>
                    <div
                      className={cn(
                        'flex flex-wrap items-center gap-x-2 gap-y-2 rounded-md border border-border/60 bg-card/80 px-2 py-1.5 shadow-xs',
                        'dark:bg-card/25',
                      )}
                    >
                      <label
                        htmlFor={`${codConfirmFormId}-avail-from`}
                        className="w-7 shrink-0 text-[11px] font-medium leading-none text-muted-foreground"
                      >
                        De
                      </label>
                      <select
                        id={`${codConfirmFormId}-avail-from`}
                        value={draft.deliveryAvailableFrom}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            deliveryAvailableFrom: e.target.value,
                          }))
                        }
                        disabled={savingThisOrder}
                        className={cn(
                          'h-8 min-w-[5.5rem] flex-1 rounded-md border border-input bg-background px-2 text-xs tabular-nums shadow-xs outline-none transition-colors sm:max-w-[9rem]',
                          'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40',
                          'disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30',
                        )}
                      >
                        <option value="">—</option>
                        {COD_CLIENT_AVAIL_TIME_SLOTS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <span
                        className="hidden shrink-0 text-muted-foreground sm:inline"
                        aria-hidden
                      >
                        <ArrowRight className="size-3.5 opacity-60" strokeWidth={2} />
                      </span>
                      <label
                        htmlFor={`${codConfirmFormId}-avail-to`}
                        className="w-7 shrink-0 text-[11px] font-medium leading-none text-muted-foreground sm:w-6"
                      >
                        À
                      </label>
                      <select
                        id={`${codConfirmFormId}-avail-to`}
                        value={draft.deliveryAvailableTo}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            deliveryAvailableTo: e.target.value,
                          }))
                        }
                        disabled={savingThisOrder}
                        className={cn(
                          'h-8 min-w-[5.5rem] flex-1 rounded-md border border-input bg-background px-2 text-xs tabular-nums shadow-xs outline-none transition-colors sm:max-w-[9rem]',
                          'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40',
                          'disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30',
                        )}
                      >
                        <option value="">—</option>
                        {COD_CLIENT_AVAIL_TIME_SLOTS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <StickyNote className="size-3.5 opacity-80" aria-hidden />
                  Notes internes
                </div>
                <div className="rounded-xl border border-border/80 bg-muted/20 p-4 dark:bg-muted/10">
                  <textarea
                    id={`${codConfirmFormId}-notes`}
                    rows={3}
                    value={draft.notes}
                    onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
                    className={cn(
                      'min-h-[5rem] w-full resize-y rounded-lg border border-input bg-card px-3 py-2.5 text-sm outline-none transition-colors',
                      'placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
                      'disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30',
                    )}
                    placeholder="Instructions livraison, créneau…"
                  />
                </div>
              </div>

              {confirmError ? (
                <div
                  className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                  role="alert"
                >
                  {confirmError}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-border bg-muted/15 px-6 py-4 dark:bg-muted/10">
              <DialogPrimitive.Close asChild>
                <Button type="button" variant="outline" disabled={savingThisOrder}>
                  Annuler
                </Button>
              </DialogPrimitive.Close>
              <Button
                type="button"
                title={
                  cannotSubmitWhileDeliveryLoading
                    ? 'Chargement inventaire et entrepôts…'
                    : cannotSubmitWarehouseStockBreak
                      ? 'Ajustez les stocks par entrepôt ou choisissez un autre mode de livraison.'
                      : cannotSubmitInsufficientWarehouse
                        ? 'Stock insuffisant dans l’entrepôt sélectionné pour toutes les lignes.'
                        : cannotSubmitWarehouse
                          ? 'Choisissez un entrepôt de préparation.'
                          : undefined
                }
                disabled={
                  savingThisOrder ||
                  !order ||
                  cannotSubmitWhileDeliveryLoading ||
                  cannotSubmitWarehouseStockBreak ||
                  cannotSubmitWarehouse ||
                  cannotSubmitInsufficientWarehouse
                }
                className={academySuccessSolid}
                onClick={() => void onSubmit(draft, false)}
              >
                {savingThisOrder ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Enregistrement…
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="size-4" aria-hidden />
                    Valider la confirmation
                  </>
                )}
              </Button>
            </div>
            </>
            )}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <DialogPrimitive.Root
        open={codBlacklistWarn !== null}
        onOpenChange={(open) => {
          if (!open) onDismissBlacklistWarn()
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay
            className={cn(
              'fixed inset-0 z-[60] bg-black/55 backdrop-blur-[1px]',
              'data-[state=open]:animate-in data-[state=open]:fade-in-0',
              'data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
            )}
          />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className={cn(
              'fixed left-1/2 top-1/2 z-[60] grid w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-2xl border border-border bg-card p-6 shadow-xl outline-none',
              'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-150',
              'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-150',
            )}
          >
            <DialogPrimitive.Title className="text-lg font-semibold text-foreground">
              Client blacklisté
            </DialogPrimitive.Title>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">
                ⛔ Ce client a été marqué comme indésirable.
              </p>
              <p>
                {codBlacklistWarn?.customerName ? (
                  <>
                    <span className="text-foreground">{codBlacklistWarn.customerName}</span>
                    {codBlacklistWarn.customerPhone ? (
                      <>
                        {' '}
                        · <span className="tabular-nums">{codBlacklistWarn.customerPhone}</span>
                      </>
                    ) : null}
                  </>
                ) : codBlacklistWarn?.customerPhone ? (
                  <span className="tabular-nums">{codBlacklistWarn.customerPhone}</span>
                ) : null}
              </p>
              <p>Voulez-vous quand même confirmer cette commande ?</p>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={onDismissBlacklistWarn}>
                Annuler
              </Button>
              {userCanForceBlacklistConfirm(user) ? (
                <Button
                  type="button"
                  variant="destructive"
                  className="bg-amber-700 text-white hover:bg-amber-800 dark:bg-amber-700 dark:hover:bg-amber-600"
                  disabled={
                    savingThisOrder ||
                    cannotSubmitWhileDeliveryLoading ||
                    cannotSubmitWarehouseStockBreak ||
                    cannotSubmitWarehouse ||
                    cannotSubmitInsufficientWarehouse
                  }
                  onClick={() => void onSubmit(draft, true)}
                >
                  Confirmer quand même (admin)
                </Button>
              ) : null}
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  )
}

export const CodConfirmOrderDialog = memo(CodConfirmOrderDialogInner)
