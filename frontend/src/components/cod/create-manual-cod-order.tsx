import { Loader2, Plus, ShoppingBag, Trash2, X } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useId, useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { ApiError } from '@/lib/api'
import { getCodAppSettings, getFulfillmentAppSettings } from '@/lib/app-settings-api'
import {
  deliveryOptionLabel,
  deliveryOptionToType,
  type DeliveryUiOption,
} from '@/lib/cod-confirm-draft'
import {
  academyPrimarySolidButtonClass,
  academyPrimaryToolbarButtonClass,
} from '@/lib/academy-ui'
import { deriveManualOrderSourceLabelsForPicker } from '@/lib/cod-manual-order-sources-ui'
import {
  formatManualOrderTotalDisplay,
  manualOrderSelectClass,
  manualOrderSelectClassName,
  splitCustomerFullName,
  TUNISIA_24_GOVERNORATES,
  type ManualOrderLineItem,
} from '@/lib/cod-manual-order-form'
import {
  createManualCodOrder,
  listShopifyProductsCatalog,
  type ShopifyCatalogProduct,
} from '@/lib/shopify-api'
import { cn } from '@/lib/utils'

export type CreateManualCodOrderActionsProps = {
  shopDomain: string | null
  disabled?: boolean
  onCreated?: () => void
}

export function CreateManualCodOrderActions({
  shopDomain,
  disabled = false,
  onCreated,
}: CreateManualCodOrderActionsProps) {
  const { token } = useAuth()
  const { isReady: fulfillmentNavReady, deliveryDropdownOptions } = useFulfillmentNavigation()
  const queryClient = useQueryClient()
  const createManualFormId = useId()

  const [createManualOrderOpen, setCreateManualOrderOpen] = useState(false)
  const [manualSourcePick, setManualSourcePick] = useState('')
  const [manualSourceOther, setManualSourceOther] = useState('')
  const [manualFullName, setManualFullName] = useState('')
  const [manualPhone, setManualPhone] = useState('')
  const [manualAddress1, setManualAddress1] = useState('')
  const [manualCity, setManualCity] = useState('')
  const [manualNotes, setManualNotes] = useState('')
  const [manualTotal, setManualTotal] = useState('')
  const [manualLineItems, setManualLineItems] = useState<ManualOrderLineItem[]>([
    { productKey: null, title: '', quantity: 1 },
  ])
  const [manualLivraisonGratuite, setManualLivraisonGratuite] = useState(true)
  const [manualFraisLivraison, setManualFraisLivraison] = useState('')
  const [manualFraisRetour, setManualFraisRetour] = useState('')
  const [manualOrderPreConfirmed, setManualOrderPreConfirmed] = useState(true)
  const [manualPreConfirmPurchaseReason, setManualPreConfirmPurchaseReason] = useState('')
  const [manualDeliveryUiOption, setManualDeliveryUiOption] = useState<DeliveryUiOption | null>(null)
  const [createManualError, setCreateManualError] = useState<string | null>(null)
  const [createManualSaving, setCreateManualSaving] = useState(false)

  const codSettingsQuery = useQuery({
    queryKey: ['app-settings', 'cod'],
    queryFn: () => getCodAppSettings(token!),
    enabled: !!token,
  })

  const fulfillmentSettingsQuery = useQuery({
    queryKey: ['app-settings', 'fulfillment', shopDomain],
    queryFn: () => getFulfillmentAppSettings(token!),
    enabled: !!token && !!shopDomain && createManualOrderOpen,
  })

  const manualDeliveryUiOptions = useMemo(
    () => [...deliveryDropdownOptions],
    [deliveryDropdownOptions],
  )

  const manualDeliveryForcedOption = useMemo<DeliveryUiOption | null>(
    () => (manualDeliveryUiOptions.length === 1 ? manualDeliveryUiOptions[0] : null),
    [manualDeliveryUiOptions],
  )

  const selectedManualDeliveryUiOption =
    manualDeliveryForcedOption ?? manualDeliveryUiOption

  const productsCatalogQuery = useQuery({
    queryKey: ['shopify-products-catalog', shopDomain],
    queryFn: () => listShopifyProductsCatalog(token!, shopDomain!),
    enabled: !!token && !!shopDomain && createManualOrderOpen,
  })

  const catalogById = useMemo(() => {
    const rows = productsCatalogQuery.data
    if (!rows?.length) return new Map<number, ShopifyCatalogProduct>()
    return new Map(rows.map((p) => [p.id, p]))
  }, [productsCatalogQuery.data])

  const manualOrderCatalogSubtotal = useMemo(() => {
    let sum = 0
    for (const line of manualLineItems) {
      if (typeof line.productKey !== 'number') continue
      const p = catalogById.get(line.productKey)
      const unit = p?.unitPrice
      if (unit == null || !Number.isFinite(unit)) continue
      const q = Math.max(1, Math.floor(Number(line.quantity)) || 1)
      sum += unit * q
    }
    return sum
  }, [manualLineItems, catalogById])

  const manualShippingFeeNumber = useMemo(() => {
    if (manualLivraisonGratuite) return 0
    const raw = manualFraisLivraison.trim().replace(/\s/g, '').replace(',', '.')
    const n = Number.parseFloat(raw)
    return Number.isFinite(n) && n >= 0 ? n : 0
  }, [manualLivraisonGratuite, manualFraisLivraison])

  const manualReturnFeeNumber = useMemo(() => {
    const raw = manualFraisRetour.trim().replace(/\s/g, '').replace(',', '.')
    const n = Number.parseFloat(raw)
    return Number.isFinite(n) && n >= 0 ? n : 0
  }, [manualFraisRetour])

  const manualOrderGrandTotal = useMemo(
    () => manualOrderCatalogSubtotal + manualShippingFeeNumber + manualReturnFeeNumber,
    [manualOrderCatalogSubtotal, manualShippingFeeNumber, manualReturnFeeNumber],
  )

  useEffect(() => {
    if (!createManualOrderOpen) return
    if (manualOrderGrandTotal > 0) {
      setManualTotal(formatManualOrderTotalDisplay(manualOrderGrandTotal))
    } else {
      setManualTotal('')
    }
  }, [createManualOrderOpen, manualOrderGrandTotal])

  const manualOrderSourcesList = useMemo(
    () => deriveManualOrderSourceLabelsForPicker(codSettingsQuery.data),
    [codSettingsQuery.data],
  )

  const manualOrderPurchaseReasonOptions = useMemo(
    () => codSettingsQuery.data?.codPurchaseReasons ?? [],
    [codSettingsQuery.data?.codPurchaseReasons],
  )

  const resetCreateManualForm = useCallback(() => {
    setManualSourcePick('')
    setManualSourceOther('')
    setManualFullName('')
    setManualPhone('')
    setManualAddress1('')
    setManualCity('')
    setManualNotes('')
    setManualTotal('')
    setManualLineItems([{ productKey: null, title: '', quantity: 1 }])
    setManualLivraisonGratuite(true)
    setManualFraisLivraison('')
    setManualFraisRetour('')
    setManualOrderPreConfirmed(true)
    setManualPreConfirmPurchaseReason('')
    setManualDeliveryUiOption(null)
    setCreateManualError(null)
  }, [])

  useEffect(() => {
    if (!createManualOrderOpen || !fulfillmentNavReady) return
    const opts = manualDeliveryUiOptions
    if (opts.length === 0) {
      setManualDeliveryUiOption(null)
      return
    }
    const forced = opts.length === 1 ? opts[0] : null
    if (forced) {
      setManualDeliveryUiOption(forced)
      return
    }
    setManualDeliveryUiOption((prev) => (prev && opts.includes(prev) ? prev : opts[0]))
  }, [createManualOrderOpen, fulfillmentNavReady, manualDeliveryUiOptions])

  const applyManualOrderDefaultsFromSettings = useCallback(() => {
    const d = codSettingsQuery.data
    const ship = d?.codManualOrderDefaultDeliveryFeeTnd ?? 0
    const ret = d?.codManualOrderDefaultReturnFeeTnd ?? 0
    if (Number.isFinite(ship) && ship > 0) {
      setManualLivraisonGratuite(false)
      setManualFraisLivraison(formatManualOrderTotalDisplay(ship))
    }
    if (Number.isFinite(ret) && ret > 0) {
      setManualFraisRetour(formatManualOrderTotalDisplay(ret))
    }
  }, [codSettingsQuery.data])

  const submitCreateManualOrder = useCallback(async () => {
    if (!token || !shopDomain) return
    const totalRaw = manualTotal.trim().replace(',', '.')
    const total = Number.parseFloat(totalRaw)
    if (!Number.isFinite(total) || total < 0.001) {
      setCreateManualError('Indiquez un montant total valide (minimum 0,001).')
      return
    }
    const items = manualLineItems
      .map((l) => ({
        title: l.title.trim(),
        quantity: Math.max(1, Math.floor(Number(l.quantity)) || 1),
      }))
      .filter((l) => l.title.length > 0)
    if (items.length === 0) {
      setCreateManualError('Ajoutez au moins une ligne avec un nom de produit.')
      return
    }
    const resolvedSource =
      manualSourcePick === '__other__' ? manualSourceOther.trim() : manualSourcePick.trim()

    if (
      manualOrderPreConfirmed &&
      manualOrderPurchaseReasonOptions.length > 0 &&
      !manualPreConfirmPurchaseReason.trim()
    ) {
      setCreateManualError(
        'Choisissez un motif d’achat (requis pour une commande déjà confirmée).',
      )
      return
    }

    if (!selectedManualDeliveryUiOption) {
      setCreateManualError(
        'Aucun mode de livraison actif pour cette boutique. Activez un mode dans les paramètres fulfillment.',
      )
      return
    }

    setCreateManualSaving(true)
    setCreateManualError(null)
    try {
      const nameParts = splitCustomerFullName(manualFullName)
      await createManualCodOrder(
        token,
        {
          shopDomain,
          sourceLabel: resolvedSource || undefined,
          customerFirstName: nameParts.customerFirstName,
          customerLastName: nameParts.customerLastName,
          customerPhone: manualPhone.trim() || undefined,
          address1: manualAddress1.trim() || undefined,
          city: manualCity.trim() || undefined,
          notes: manualNotes.trim() || undefined,
          preConfirmed: manualOrderPreConfirmed || undefined,
          purchaseReason:
            manualOrderPreConfirmed && manualPreConfirmPurchaseReason.trim()
              ? manualPreConfirmPurchaseReason.trim()
              : undefined,
          deliveryType: deliveryOptionToType(selectedManualDeliveryUiOption),
          totalPriceTnd: total,
          lineItems: items,
        },
        shopDomain,
      )
      setCreateManualOrderOpen(false)
      resetCreateManualForm()
      void queryClient.invalidateQueries({ queryKey: ['cod-orders'] })
      onCreated?.()
    } catch (e) {
      setCreateManualError(e instanceof ApiError ? e.message : 'Création impossible.')
    } finally {
      setCreateManualSaving(false)
    }
  }, [
    token,
    shopDomain,
    manualTotal,
    manualLineItems,
    manualSourcePick,
    manualSourceOther,
    manualFullName,
    manualPhone,
    manualAddress1,
    manualCity,
    manualNotes,
    manualOrderPreConfirmed,
    manualPreConfirmPurchaseReason,
    manualOrderPurchaseReasonOptions.length,
    selectedManualDeliveryUiOption,
    queryClient,
    resetCreateManualForm,
    onCreated,
  ])

  const openCreateDialog = useCallback(() => {
    resetCreateManualForm()
    applyManualOrderDefaultsFromSettings()
    setCreateManualOrderOpen(true)
  }, [resetCreateManualForm, applyManualOrderDefaultsFromSettings])

  return (
    <>
      <Button
        type="button"
        size="lg"
        className={cn(
          academyPrimaryToolbarButtonClass,
          'h-9 shrink-0 gap-2 px-3 text-sm leading-none text-white [&_svg]:text-white',
        )}
        onClick={openCreateDialog}
        disabled={disabled || !shopDomain}
      >
        <Plus className="size-4 shrink-0 text-white" aria-hidden />
        Créer commande
      </Button>
    <DialogPrimitive.Root
      open={createManualOrderOpen}
      onOpenChange={(open) => {
        setCreateManualOrderOpen(open)
        if (!open) resetCreateManualForm()
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
          )}
        />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            'fixed left-1/2 top-1/2 z-50 grid max-h-[min(92vh,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-0 overflow-y-auto rounded-2xl border border-border bg-card p-0 shadow-xl outline-none ring-1 ring-black/[0.04] dark:ring-white/10',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95',
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border bg-muted/25 px-6 pb-4 pt-5 dark:bg-muted/15">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div
                className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#1F2937]/12 text-[#1F2937] shadow-inner dark:bg-primary/15 dark:text-primary"
                aria-hidden
              >
                <ShoppingBag className="size-5" />
              </div>
              <div className="min-w-0 space-y-1 pt-0.5">
                <DialogPrimitive.Title className="text-lg font-semibold leading-snug tracking-tight text-foreground">
                  Créer une commande manuelle
                </DialogPrimitive.Title>
              </div>
            </div>
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="ghost" size="icon-sm" className="-mr-1 shrink-0" aria-label="Fermer">
                <X className="size-4" aria-hidden />
              </Button>
            </DialogPrimitive.Close>
          </div>

          <div className="space-y-4 px-6 pb-2 pt-5">
            <div className="space-y-1.5">
              <label htmlFor={`${createManualFormId}-src`} className="text-sm font-medium text-foreground">
                Source
              </label>
              <select
                id={`${createManualFormId}-src`}
                value={manualSourcePick}
                onChange={(e) => {
                  const v = e.target.value
                  setManualSourcePick(v)
                  if (v !== '__other__') setManualSourceOther('')
                }}
                className={manualOrderSelectClassName}
              >
                <option value="">— Choisir une source —</option>
                {manualOrderSourcesList.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                <option value="__other__">Autre (saisie libre)…</option>
              </select>
              {manualSourcePick === '__other__' ? (
                <Input
                  id={`${createManualFormId}-src-other`}
                  placeholder="Précisez la source"
                  value={manualSourceOther}
                  onChange={(e) => setManualSourceOther(e.target.value)}
                  autoComplete="off"
                  className="h-10 bg-card"
                />
              ) : null}
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${createManualFormId}-fullname`} className="text-sm font-medium text-foreground">
                Nom complet
              </label>
              <Input
                id={`${createManualFormId}-fullname`}
                value={manualFullName}
                onChange={(e) => setManualFullName(e.target.value)}
                className="h-10 bg-card"
                autoComplete="name"
                placeholder="Prénom et nom"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${createManualFormId}-ph`} className="text-sm font-medium text-foreground">
                Téléphone
              </label>
              <Input
                id={`${createManualFormId}-ph`}
                type="tel"
                value={manualPhone}
                onChange={(e) => setManualPhone(e.target.value)}
                className="h-10 bg-card"
                autoComplete="tel"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${createManualFormId}-a1`} className="text-sm font-medium text-foreground">
                Adresse
              </label>
              <Input
                id={`${createManualFormId}-a1`}
                value={manualAddress1}
                onChange={(e) => setManualAddress1(e.target.value)}
                className="h-10 bg-card"
                autoComplete="street-address"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${createManualFormId}-city`} className="text-sm font-medium text-foreground">
                Ville
              </label>
              <select
                id={`${createManualFormId}-city`}
                className={manualOrderSelectClass}
                value={manualCity}
                onChange={(e) => setManualCity(e.target.value)}
                autoComplete="address-level2"
              >
                <option value="">Choisir une ville…</option>
                {TUNISIA_24_GOVERNORATES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">Lignes produit</p>
              {productsCatalogQuery.isError ? (
                <div className="rounded-md border border-destructive/35 bg-destructive/5 px-2.5 py-2 text-xs text-destructive" role="alert">
                  <p className="font-medium leading-snug">
                    {productsCatalogQuery.error instanceof ApiError
                      ? productsCatalogQuery.error.message
                      : 'Impossible de charger le catalogue Shopify.'}
                  </p>
                  <p className="mt-1 text-[11px] font-normal leading-snug text-muted-foreground">
                    502 = l’API Shopify a refusé la requête ou le réseau a échoué (vérifiez la connexion boutique,
                    le scope <span className="font-mono">read_products</span>, ou redémarrez le backend en local).
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2 h-7 border-destructive/30 text-xs"
                    onClick={() => void productsCatalogQuery.refetch()}
                  >
                    Réessayer
                  </Button>
                </div>
              ) : null}
              <div className="space-y-2">
                {manualLineItems.map((line, idx) => (
                  <div key={idx} className="flex flex-wrap items-end gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      {idx === 0 ? (
                        <span className="text-[11px] text-muted-foreground">Produit</span>
                      ) : null}
                      <select
                        aria-label={idx === 0 ? 'Produit' : `Produit, ligne ${idx + 1}`}
                        className={manualOrderSelectClass}
                        disabled={
                          !shopDomain ||
                          productsCatalogQuery.isLoading ||
                          productsCatalogQuery.isFetching
                        }
                        value={line.productKey === null ? '' : String(line.productKey)}
                        onChange={(e) => {
                          const v = e.target.value
                          setManualLineItems((rows) =>
                            rows.map((r, i) => {
                              if (i !== idx) return r
                              if (v === '') {
                                return { ...r, productKey: null, title: '' }
                              }
                              const id = Number.parseInt(v, 10)
                              if (!Number.isFinite(id)) return r
                              const pr = catalogById.get(id)
                              return {
                                ...r,
                                productKey: id,
                                title: pr?.title ?? '',
                              }
                            }),
                          )
                        }}
                      >
                        <option value="">
                          {productsCatalogQuery.isLoading || productsCatalogQuery.isFetching
                            ? 'Chargement des produits…'
                            : 'Choisir un produit…'}
                        </option>
                        {(productsCatalogQuery.data ?? []).map((p) => (
                          <option key={p.id} value={String(p.id)}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex min-w-0 items-end gap-1.5">
                      <div className="w-24 shrink-0 space-y-1">
                        {idx === 0 ? (
                          <span className="text-[11px] text-muted-foreground">Qté</span>
                        ) : null}
                        <Input
                          type="number"
                          min={1}
                          step={1}
                          value={line.quantity || ''}
                          onChange={(e) => {
                            const n = Number.parseInt(e.target.value, 10)
                            setManualLineItems((rows) =>
                              rows.map((r, i) =>
                                i === idx ? { ...r, quantity: Number.isFinite(n) && n >= 1 ? n : 1 } : r,
                              ),
                            )
                          }}
                          className="h-10 bg-card font-mono tabular-nums"
                        />
                      </div>
                      {idx === manualLineItems.length - 1 ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-lg"
                          className="h-10 w-10 shrink-0 rounded-lg border-dashed"
                          aria-label="Ajouter une ligne"
                          onClick={() =>
                            setManualLineItems((rows) => [
                              ...rows,
                              { productKey: null, title: '', quantity: 1 },
                            ])
                          }
                        >
                          <Plus className="size-4" aria-hidden />
                        </Button>
                      ) : null}
                    </div>
                    {manualLineItems.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                        aria-label="Supprimer la ligne"
                        onClick={() =>
                          setManualLineItems((rows) => rows.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    ) : (
                      <span className="w-9 shrink-0 sm:w-8" aria-hidden />
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      id={`${createManualFormId}-liv-gratuite`}
                      type="checkbox"
                      checked={manualLivraisonGratuite}
                      onChange={(e) => setManualLivraisonGratuite(e.target.checked)}
                      className="size-4 shrink-0 rounded border-input text-[#1F2937] focus-visible:ring-2 focus-visible:ring-ring/50 dark:border-border dark:text-primary"
                    />
                    <label
                      htmlFor={`${createManualFormId}-liv-gratuite`}
                      className="cursor-pointer text-sm font-medium text-foreground"
                    >
                      Livraison gratuite
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      id={`${createManualFormId}-preconf`}
                      type="checkbox"
                      checked={manualOrderPreConfirmed}
                      onChange={(e) => {
                        const on = e.target.checked
                        setManualOrderPreConfirmed(on)
                        if (!on) setManualPreConfirmPurchaseReason('')
                      }}
                      className="size-4 shrink-0 rounded border-input text-[#1F2937] focus-visible:ring-2 focus-visible:ring-ring/50 dark:border-border dark:text-primary"
                    />
                    <label
                      htmlFor={`${createManualFormId}-preconf`}
                      className="cursor-pointer text-sm font-medium text-foreground"
                    >
                      Confirmée
                    </label>
                  </div>
                </div>
                {manualOrderPreConfirmed && manualOrderPurchaseReasonOptions.length > 0 ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor={`${createManualFormId}-motif-achat`}
                      className="text-sm font-medium text-foreground"
                    >
                      Motif d’achat
                    </label>
                    <select
                      id={`${createManualFormId}-motif-achat`}
                      className={manualOrderSelectClass}
                      value={manualPreConfirmPurchaseReason}
                      onChange={(e) => setManualPreConfirmPurchaseReason(e.target.value)}
                    >
                      <option value="">Choisir un motif…</option>
                      {manualOrderPurchaseReasonOptions.map((o) => (
                        <option key={o.id} value={o.label.trim()}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                {!manualLivraisonGratuite ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor={`${createManualFormId}-frais-liv`}
                      className="text-sm font-medium text-foreground"
                    >
                      Frais de livraison (TND)
                    </label>
                    <Input
                      id={`${createManualFormId}-frais-liv`}
                      inputMode="decimal"
                      placeholder="ex. 7 ou 7,500"
                      value={manualFraisLivraison}
                      onChange={(e) => setManualFraisLivraison(e.target.value)}
                      className="h-10 bg-card font-mono tabular-nums"
                    />
                  </div>
                ) : null}
                <div className="space-y-1.5">
                  <label
                    htmlFor={`${createManualFormId}-frais-retour`}
                    className="text-sm font-medium text-foreground"
                  >
                    Frais de retour (TND)
                  </label>
                  <Input
                    id={`${createManualFormId}-frais-retour`}
                    inputMode="decimal"
                    placeholder="ex. 0 ou 3,500"
                    value={manualFraisRetour}
                    onChange={(e) => setManualFraisRetour(e.target.value)}
                    className="h-10 bg-card font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${createManualFormId}-tot`} className="text-sm font-medium text-foreground">
                Total (TND)
              </label>
              <Input
                id={`${createManualFormId}-tot`}
                inputMode="decimal"
                placeholder="ex. 59 ou 59,000"
                value={manualTotal}
                onChange={(e) => setManualTotal(e.target.value)}
                className="h-10 bg-card font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor={`${createManualFormId}-delivery`}
                className="text-sm font-medium text-foreground"
              >
                Livraison
              </label>
              <select
                id={`${createManualFormId}-delivery`}
                className={manualOrderSelectClass}
                value={selectedManualDeliveryUiOption ?? ''}
                disabled={
                  !fulfillmentNavReady ||
                  manualDeliveryUiOptions.length === 0 ||
                  !!manualDeliveryForcedOption ||
                  createManualSaving
                }
                onChange={(e) => {
                  const v = e.target.value as DeliveryUiOption
                  if (v === 'internal' || v === 'externe' || v === 'fulfillment') {
                    setManualDeliveryUiOption(v)
                  }
                }}
              >
                {!fulfillmentNavReady ? (
                  <option value="">Chargement…</option>
                ) : manualDeliveryUiOptions.length === 0 ? (
                  <option value="">Aucun mode actif</option>
                ) : (
                  manualDeliveryUiOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {deliveryOptionLabel(opt, fulfillmentSettingsQuery.data ?? null)}
                    </option>
                  ))
                )}
              </select>
              {fulfillmentNavReady && manualDeliveryUiOptions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Activez au moins un mode (livraison interne, externe ou fulfillment center) pour
                  cette boutique.
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${createManualFormId}-notes`} className="text-sm font-medium text-foreground">
                Notes (optionnel)
              </label>
              <textarea
                id={`${createManualFormId}-notes`}
                rows={3}
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                className={cn(
                  'min-h-[72px] w-full resize-y rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none',
                  'placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
                  'dark:bg-input/30',
                )}
                placeholder="Informations utiles pour la confirmation…"
              />
            </div>
            {createManualError ? (
              <div
                className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {createManualError}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-border bg-muted/15 px-6 py-4 dark:bg-muted/10">
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="outline" disabled={createManualSaving}>
                Annuler
              </Button>
            </DialogPrimitive.Close>
            <Button
              type="button"
              className={cn(academyPrimarySolidButtonClass)}
              disabled={createManualSaving || !shopDomain}
              onClick={() => void submitCreateManualOrder()}
            >
              {createManualSaving ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Création…
                </>
              ) : (
                <>
                  <ShoppingBag className="size-4" aria-hidden />
                  Créer la commande
                </>
              )}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
    </>
  )
}
