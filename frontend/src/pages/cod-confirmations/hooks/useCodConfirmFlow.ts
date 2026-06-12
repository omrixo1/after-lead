import { startTransition, useCallback, useMemo, useRef, useState } from 'react'
import type { QueryClient } from '@tanstack/react-query'

import type { AuthUser } from '@/auth/types'
import {
  isCodRealInsufficientStockFailure,
  type CodInsufficientStockFailure,
} from '@/components/cod-confirm-order-dialog'
import { ApiError } from '@/lib/api'
import type { FulfillmentAppSettings } from '@/lib/app-settings-api'
import type { CodConfirmDraft, CodPreparationWarehouseOption, DeliveryUiOption } from '@/lib/cod-confirm-draft'
import { deliveryOptionToType } from '@/lib/cod-confirm-draft'
import { invalidatePackPickAfterCodConfirm } from '@/lib/pack-pick-queries'
import {
  codStockPreviewCacheKey,
  getCachedCodStockPreview,
  invalidateCodStockPreview,
  setCachedCodStockPreview,
} from '@/lib/cod-stock-preview-cache'
import {
  codConfirmDeliveryUiOptionsForOrder,
  codConfirmForcedUiOptionForOrder,
  codConfirmRequiresInternalPrep,
  codConfirmRequiresWarehousePrepAtConfirm,
  codPrepStockPreviewOpts,
  intersectDeliveryUiOptions,
  orderFulfillmentDeliveryContext,
  tenantFulfillmentActiveUiOptions,
} from '@/lib/order-fulfillment-delivery-options'
import {
  listCodPreparationWarehouses,
  previewCodConfirmationStock,
  upsertCodConfirmation,
  type CodConfirmationStatus,
  type CodDeliveryType,
  type CodOrderConfirmation,
  COD_FULFILLMENT_ERROR_CODES,
  codFulfillmentErrorCodeFromBody,
  type ShopifyOrder,
} from '@/lib/shopify-api'
import {
  parseCustomerBlacklistedPayload,
  parseInsufficientStockPayload,
  userCanForceBlacklistConfirm,
} from '@/pages/cod-confirmations/lib/cod-api-errors'
import { mergeOptimisticCodConfirmation } from '@/pages/cod-confirmations/lib/cod-optimistic'

export type CodPurchaseReasonOption = {
  id: string
  label: string
}

export type UseCodConfirmFlowParams = {
  token: string | null
  user: AuthUser | null
  userTenantId?: string
  selectedShopDomain: string | null
  fulfillmentSettings: FulfillmentAppSettings | null
  codDeliveryUiOptions: DeliveryUiOption[]
  deferInterneExterneToPackPick: boolean
  codPurchaseReasonOptions: CodPurchaseReasonOption[]
  confirmationsByOrderId: Record<string, CodOrderConfirmation>
  setConfirmationsByOrderId: React.Dispatch<
    React.SetStateAction<Record<string, CodOrderConfirmation>>
  >
  patchCodOrdersQueryCache: (orderId: number, row: CodOrderConfirmation) => void
  patchOrderWarehouseInCodCache: (
    orderId: number,
    warehouseId: string,
    warehouseName: string | null,
  ) => void
  revertCodOptimisticOnError: (
    order: ShopifyOrder,
    prevSnapshot: CodOrderConfirmation | undefined,
  ) => void
  setSavingOrderId: React.Dispatch<React.SetStateAction<number | null>>
  setError: React.Dispatch<React.SetStateAction<string | null>>
  setStockMappingWarning: React.Dispatch<React.SetStateAction<string | null>>
  queryClient: QueryClient
}

export function useCodConfirmFlow({
  token,
  user,
  userTenantId,
  selectedShopDomain,
  fulfillmentSettings,
  codDeliveryUiOptions,
  deferInterneExterneToPackPick,
  codPurchaseReasonOptions,
  confirmationsByOrderId,
  setConfirmationsByOrderId,
  patchCodOrdersQueryCache,
  patchOrderWarehouseInCodCache,
  revertCodOptimisticOnError,
  setSavingOrderId,
  setError,
  setStockMappingWarning,
  queryClient,
}: UseCodConfirmFlowParams) {
  const stockPreviewSeqRef = useRef(0)
  const stockPrefetchHoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [confirmModalOrder, setConfirmModalOrder] = useState<ShopifyOrder | null>(null)
  /** Incrémenté à chaque ouverture de la modale de confirmation (réhydratation du brouillon dans le sous-arbre isolé). */
  const [confirmOpenSeq, setConfirmOpenSeq] = useState(0)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [confirmInsufficientStock, setConfirmInsufficientStock] = useState<
    CodInsufficientStockFailure[] | null
  >(null)
  const [confirmStockPreviewLoading, setConfirmStockPreviewLoading] = useState(false)
  const [confirmWarehouseOptions, setConfirmWarehouseOptions] = useState<
    CodPreparationWarehouseOption[]
  >([])
  const [confirmWarehouseLoading, setConfirmWarehouseLoading] = useState(false)
  const [codBlacklistWarn, setCodBlacklistWarn] = useState<{
    customerName: string | null
    customerPhone: string | null
  } | null>(null)

  const confirmModalDeliveryUiOptions = useMemo(() => {
    const settingsModes =
      fulfillmentSettings != null
        ? tenantFulfillmentActiveUiOptions(fulfillmentSettings)
        : null
    const base = (() => {
      if (!confirmModalOrder) return codDeliveryUiOptions
      const forOrder = codConfirmDeliveryUiOptionsForOrder(
        orderFulfillmentDeliveryContext(confirmModalOrder),
        codDeliveryUiOptions,
      )
      return forOrder.length > 0 ? forOrder : codDeliveryUiOptions
    })()
    return fulfillmentSettings != null
      ? intersectDeliveryUiOptions(base, settingsModes ?? [])
      : base
  }, [confirmModalOrder, codDeliveryUiOptions, fulfillmentSettings])

  const confirmModalDeliveryForcedOption = useMemo(() => {
    if (!confirmModalOrder) {
      return confirmModalDeliveryUiOptions.length === 1
        ? confirmModalDeliveryUiOptions[0]!
        : null
    }
    return codConfirmForcedUiOptionForOrder(
      orderFulfillmentDeliveryContext(confirmModalOrder),
      codDeliveryUiOptions,
    )
  }, [confirmModalOrder, codDeliveryUiOptions, confirmModalDeliveryUiOptions])

  const applyStockPreviewResponse = useCallback(
    (res: Awaited<ReturnType<typeof previewCodConfirmationStock>>, orderId: number) => {
      if (res.checked && res.ok) {
        setConfirmInsufficientStock(null)
        return
      }
      if (res.checked === false) {
        if (
          res.reason === 'ORDER_NOT_FOUND' ||
          res.reason === 'NEED_DELIVERY_UI_OPTION' ||
          res.reason === 'MANUAL_ORDER' ||
          res.reason === 'FULFILLMENT_CENTER'
        ) {
          if (res.reason === 'ORDER_NOT_FOUND') {
            console.warn('[STOCK] Order not found for preview — skipping stock check', orderId)
          }
          setConfirmInsufficientStock(null)
          return
        }
      }
      if (res.checked && !res.ok && res.failures.length > 0) {
        const real = res.failures.filter(
          (f) => f.reason === 'INSUFFICIENT_STOCK' || isCodRealInsufficientStockFailure(f),
        )
        setConfirmInsufficientStock(real.length > 0 ? real : null)
        return
      }
      setConfirmInsufficientStock(null)
    },
    [],
  )

  const loadConfirmPreparationWarehouses = useCallback(
    async (order: ShopifyOrder) => {
      if (!token || !selectedShopDomain || order.id < 0) {
        setConfirmWarehouseOptions([])
        setConfirmWarehouseLoading(false)
        return
      }
      setConfirmWarehouseLoading(true)
      try {
        const res = await listCodPreparationWarehouses(
          token,
          selectedShopDomain,
          order.id,
          userTenantId ?? undefined,
        )
        setConfirmWarehouseOptions(Array.isArray(res.options) ? res.options : [])
      } catch {
        setConfirmWarehouseOptions([])
      } finally {
        setConfirmWarehouseLoading(false)
      }
    },
    [token, selectedShopDomain, userTenantId],
  )

  const prefetchStockForConfirm = useCallback(
    async (
      order: ShopifyOrder,
      seq: number,
      opts?: { deliveryUiOption?: DeliveryUiOption; deliveryType?: CodDeliveryType },
    ) => {
      if (!token || !selectedShopDomain) {
        if (seq === stockPreviewSeqRef.current) setConfirmStockPreviewLoading(false)
        return
      }
      if (order.id < 0) {
        setConfirmInsufficientStock(null)
        if (seq === stockPreviewSeqRef.current) setConfirmStockPreviewLoading(false)
        return
      }

      const cacheKey = codStockPreviewCacheKey(selectedShopDomain, order.id, opts)
      const cached = getCachedCodStockPreview(cacheKey)
      if (cached) {
        if (seq !== stockPreviewSeqRef.current) return
        startTransition(() => applyStockPreviewResponse(cached, order.id))
        if (seq === stockPreviewSeqRef.current) setConfirmStockPreviewLoading(false)
        return
      }

      try {
        const res = await previewCodConfirmationStock(
          token,
          selectedShopDomain,
          order.id,
          userTenantId ?? undefined,
          opts,
        )
        setCachedCodStockPreview(cacheKey, res)
        if (seq !== stockPreviewSeqRef.current) return
        startTransition(() => applyStockPreviewResponse(res, order.id))
      } catch {
        /* précontrôle best-effort ; la confirmation refait le contrôle serveur */
      } finally {
        if (seq === stockPreviewSeqRef.current) {
          startTransition(() => setConfirmStockPreviewLoading(false))
        }
      }
    },
    [token, selectedShopDomain, userTenantId, applyStockPreviewResponse],
  )

  const warmStockPreviewCache = useCallback(
    async (order: ShopifyOrder) => {
      if (!token || !selectedShopDomain || order.id < 0) return
      if (deferInterneExterneToPackPick) return
      if (!codDeliveryUiOptions.includes('internal') && !codDeliveryUiOptions.includes('externe')) {
        return
      }
      const previewOpts = codPrepStockPreviewOpts(codDeliveryUiOptions, null)
      const cacheKey = codStockPreviewCacheKey(selectedShopDomain, order.id, previewOpts)
      if (getCachedCodStockPreview(cacheKey)) return
      try {
        const res = await previewCodConfirmationStock(
          token,
          selectedShopDomain,
          order.id,
          userTenantId ?? undefined,
          previewOpts,
        )
        setCachedCodStockPreview(cacheKey, res)
        if (confirmModalOrder?.id === order.id) {
          applyStockPreviewResponse(res, order.id)
          setConfirmStockPreviewLoading(false)
        }
      } catch {
        /* cache warm best-effort */
      }
    },
    [
      token,
      selectedShopDomain,
      userTenantId,
      codDeliveryUiOptions,
      deferInterneExterneToPackPick,
      confirmModalOrder?.id,
      applyStockPreviewResponse,
    ],
  )

  const scheduleStockPreviewWarm = useCallback(
    (order: ShopifyOrder) => {
      if (stockPrefetchHoverTimerRef.current) clearTimeout(stockPrefetchHoverTimerRef.current)
      stockPrefetchHoverTimerRef.current = setTimeout(() => {
        stockPrefetchHoverTimerRef.current = null
        void warmStockPreviewCache(order)
      }, 180)
    },
    [warmStockPreviewCache],
  )

  const openConfirmOrderModal = useCallback(
    (order: ShopifyOrder) => {
      if (stockPrefetchHoverTimerRef.current) {
        clearTimeout(stockPrefetchHoverTimerRef.current)
        stockPrefetchHoverTimerRef.current = null
      }
      stockPreviewSeqRef.current += 1
      const seq = stockPreviewSeqRef.current
      const modalOpts = codConfirmDeliveryUiOptionsForOrder(
        orderFulfillmentDeliveryContext(order),
        codDeliveryUiOptions,
      )
      const forcedOpt = codConfirmForcedUiOptionForOrder(
        orderFulfillmentDeliveryContext(order),
        codDeliveryUiOptions,
      )
      const initialSelected = forcedOpt ?? modalOpts[0] ?? null
      const needsStockPreview =
        order.id > 0 &&
        codConfirmRequiresWarehousePrepAtConfirm(initialSelected, modalOpts, codDeliveryUiOptions)
      const previewOpts = codPrepStockPreviewOpts(codDeliveryUiOptions, initialSelected)
      const cacheKey =
        needsStockPreview && selectedShopDomain
          ? codStockPreviewCacheKey(selectedShopDomain, order.id, previewOpts)
          : null
      const cachedPreview = cacheKey ? getCachedCodStockPreview(cacheKey) : null

      setConfirmModalOrder(order)
      setConfirmOpenSeq((n) => n + 1)
      setConfirmError(null)
      setConfirmInsufficientStock(null)
      setCodBlacklistWarn(null)
      setConfirmWarehouseOptions([])

      if (needsStockPreview) {
        setConfirmWarehouseLoading(true)
        void loadConfirmPreparationWarehouses(order)
      } else {
        setConfirmWarehouseLoading(false)
      }

      if (!needsStockPreview) {
        setConfirmStockPreviewLoading(false)
        return
      }

      if (cachedPreview) {
        applyStockPreviewResponse(cachedPreview, order.id)
        setConfirmStockPreviewLoading(false)
        return
      }

      setConfirmStockPreviewLoading(true)
      queueMicrotask(() => {
        void prefetchStockForConfirm(order, seq, previewOpts)
      })
    },
    [
      codDeliveryUiOptions,
      selectedShopDomain,
      loadConfirmPreparationWarehouses,
      applyStockPreviewResponse,
      prefetchStockForConfirm,
    ],
  )

  function reopenConfirmModalAfterPersistFailure(order: ShopifyOrder) {
    setConfirmModalOrder(order)
    setConfirmOpenSeq((n) => n + 1)
  }

  function handleConfirmModalPersistError(
    e: unknown,
    order: ShopifyOrder,
    prevSnapshot: CodOrderConfirmation | undefined,
    deliveryOut: CodDeliveryType | null,
    force: boolean,
  ) {
    revertCodOptimisticOnError(order, prevSnapshot)
    if (e instanceof ApiError && e.status === 409 && e.body !== undefined) {
      const failures = parseInsufficientStockPayload(e.body)
      if (failures !== null) {
        reopenConfirmModalAfterPersistFailure(order)
        setConfirmInsufficientStock(failures.length > 0 ? failures : null)
        setConfirmError(null)
        return
      }
      const blacklisted = parseCustomerBlacklistedPayload(e.body)
      if (blacklisted !== null && !force) {
        reopenConfirmModalAfterPersistFailure(order)
        if (userCanForceBlacklistConfirm(user)) {
          setCodBlacklistWarn(blacklisted)
          setConfirmError(null)
          setConfirmInsufficientStock(null)
          return
        }
        setConfirmError(
          'Ce client est sur liste noire. La confirmation est bloquée — contactez un administrateur.',
        )
        return
      }
    }
    if (e instanceof ApiError && e.body !== undefined) {
      const codCode = codFulfillmentErrorCodeFromBody(e.body)
      if (codCode === COD_FULFILLMENT_ERROR_CODES.DELIVERY_UI_OPTION_REQUIRED) {
        reopenConfirmModalAfterPersistFailure(order)
        setConfirmError(
          'Choisissez « Externe » ou « Fulfillment » : les deux modes sont actifs pour ce magasin.',
        )
        return
      }
      if (codCode === COD_FULFILLMENT_ERROR_CODES.DELIVERY_TYPE_REQUIRED) {
        reopenConfirmModalAfterPersistFailure(order)
        setConfirmError('Indiquez le mode de livraison avant de confirmer.')
        return
      }
    }
    const message =
      e instanceof ApiError
        ? e.status === 500 && deliveryOut === 'internal'
          ? 'Erreur serveur lors de la confirmation en livraison interne. Vérifiez le stock et les liaisons inventaire, puis réessayez.'
          : e.message
        : 'Enregistrement impossible.'
    setError(message)
  }

  function submitConfirmModal(draft: CodConfirmDraft, force = false) {
    if (!token || !selectedShopDomain || !confirmModalOrder) return
    const name = draft.customerName.trim()
    if (!name) {
      setConfirmError('Indiquez le nom du client.')
      return
    }
    const purchaseOptions = codPurchaseReasonOptions
    let purchaseReasonLabel: string | null | undefined = undefined
    if (purchaseOptions.length > 0) {
      const id = draft.purchaseReasonId.trim()
      if (id) {
        const opt = purchaseOptions.find((o) => o.id === id)
        if (!opt) {
          setConfirmError('Motif d’achat invalide.')
          return
        }
        purchaseReasonLabel = opt.label.trim()
      } else {
        purchaseReasonLabel = null
      }
    }
    if (
      !deferInterneExterneToPackPick &&
      confirmModalDeliveryUiOptions.length === 0 &&
      codDeliveryUiOptions.length === 0
    ) {
      setConfirmError('Configurez un mode de livraison dans Paramètres → Fulfillment.')
      return
    }
    /** Interne + externe → Pack & Pick ; Fulfillment seul reste à choisir/imposer ici. */
    const packPickOnlyDeferredConfirm =
      deferInterneExterneToPackPick && confirmModalDeliveryUiOptions.length === 0
    const selectedDeliveryOption = packPickOnlyDeferredConfirm
      ? null
      : confirmModalDeliveryForcedOption ?? draft.deliveryUiOption ?? null
    if (!packPickOnlyDeferredConfirm && !selectedDeliveryOption) {
      setConfirmError('Choisissez un mode de livraison.')
      return
    }
    const warehousePrepAtConfirm = codConfirmRequiresWarehousePrepAtConfirm(
      selectedDeliveryOption,
      confirmModalDeliveryUiOptions,
      codDeliveryUiOptions,
    )
    if (
      warehousePrepAtConfirm &&
      confirmInsufficientStock != null &&
      confirmInsufficientStock.length > 0
    ) {
      return
    }
    if (
      warehousePrepAtConfirm &&
      confirmWarehouseOptions.length > 0 &&
      !draft.warehouseId.trim()
    ) {
      setConfirmError('Choisissez l’entrepôt de préparation avant de confirmer.')
      return
    }

    const order = confirmModalOrder
    const key = String(order.id)
    const prevSnapshot = confirmationsByOrderId[key]
    const nextStatus: CodConfirmationStatus = 'confirmed'
    const deliveryOut = selectedDeliveryOption ? deliveryOptionToType(selectedDeliveryOption) : null
    const internalPrepAtConfirm = codConfirmRequiresInternalPrep(
      selectedDeliveryOption,
      confirmModalDeliveryUiOptions,
      codDeliveryUiOptions,
    )
    const availFrom =
      internalPrepAtConfirm ? draft.deliveryAvailableFrom.trim() || null : null
    const availTo =
      internalPrepAtConfirm ? draft.deliveryAvailableTo.trim() || null : null
    const optimistic = mergeOptimisticCodConfirmation(prevSnapshot, order, selectedShopDomain, {
      status: 'confirmed',
      confirmedAtSetNow: true,
      deliveryType: deliveryOut,
      customerName: name,
      customerPhone: draft.customerPhone.trim(),
      secondaryPhone: draft.secondaryPhone.trim(),
      addressLine2: draft.addressLine2.trim(),
      notes: draft.notes.trim(),
      deliveryAvailableFrom: availFrom,
      deliveryAvailableTo: availTo,
      deliveryAvailableNote: null,
      ...(purchaseOptions.length > 0 ? { purchaseReason: purchaseReasonLabel ?? null } : {}),
    })

    setConfirmationsByOrderId((p) => ({ ...p, [key]: optimistic }))
    patchCodOrdersQueryCache(order.id, optimistic)
    setConfirmError(null)
    setCodBlacklistWarn(null)
    setConfirmInsufficientStock(null)
    setConfirmModalOrder(null)
    setSavingOrderId(order.id)

    queueMicrotask(() => {
      void (async () => {
        try {
          const row = await upsertCodConfirmation(token, {
            shopDomain: selectedShopDomain,
            orderId: order.id,
            status: nextStatus,
            deliveryType: deliveryOut,
            customerName: name,
            customerPhone: draft.customerPhone.trim(),
            secondaryPhone: draft.secondaryPhone.trim(),
            addressLine2: draft.addressLine2.trim(),
            notes: draft.notes.trim(),
            ...(internalPrepAtConfirm
              ? {
                  deliveryAvailableFrom: availFrom,
                  deliveryAvailableTo: availTo,
                  deliveryAvailableNote: null,
                }
              : {
                  deliveryAvailableFrom: null,
                  deliveryAvailableTo: null,
                  deliveryAvailableNote: null,
                }),
            ...(purchaseOptions.length > 0
              ? { purchaseReason: purchaseReasonLabel ?? null }
              : purchaseReasonLabel
                ? { purchaseReason: purchaseReasonLabel }
                : {}),
            ...(force ? { force: true } : {}),
            ...(selectedDeliveryOption ? { deliveryUiOption: selectedDeliveryOption } : {}),
            ...(internalPrepAtConfirm && draft.warehouseId.trim()
              ? { warehouseId: draft.warehouseId.trim() }
              : {}),
          })
          setConfirmationsByOrderId((prev) => ({ ...prev, [key]: row }))
          patchCodOrdersQueryCache(order.id, row)
          if (internalPrepAtConfirm && draft.warehouseId.trim()) {
            const whId = draft.warehouseId.trim()
            const whName =
              confirmWarehouseOptions.find((o) => o.warehouseId === whId)?.name?.trim() ?? null
            patchOrderWarehouseInCodCache(order.id, whId, whName)
          }
          invalidateCodStockPreview(order.id, selectedShopDomain)
          invalidatePackPickAfterCodConfirm(queryClient)
          if (row.unmappedSkus?.length) {
            setStockMappingWarning(
              `Stock non tracé pour: ${row.unmappedSkus.join(', ')} — configurez le mapping produit dans Inventaire.`,
            )
          } else {
            setStockMappingWarning(null)
          }
        } catch (e) {
          handleConfirmModalPersistError(e, order, prevSnapshot, deliveryOut, force)
        } finally {
          setSavingOrderId((current) => (current === order.id ? null : current))
        }
      })()
    })
  }

  const closeConfirmModal = useCallback(() => {
    setConfirmModalOrder(null)
    setConfirmError(null)
    setConfirmInsufficientStock(null)
    setCodBlacklistWarn(null)
    setConfirmStockPreviewLoading(false)
    setConfirmWarehouseOptions([])
    setConfirmWarehouseLoading(false)
  }, [])

  const onDeliveryModeForStockPreview = useCallback(
    (opt: DeliveryUiOption) => {
      if (!confirmModalOrder || !token || !selectedShopDomain) return
      stockPreviewSeqRef.current += 1
      const seq = stockPreviewSeqRef.current
      if (opt !== 'internal' && opt !== 'externe') {
        setConfirmInsufficientStock(null)
        setConfirmStockPreviewLoading(false)
        setConfirmWarehouseOptions([])
        setConfirmWarehouseLoading(false)
        return
      }
      setConfirmStockPreviewLoading(true)
      setConfirmWarehouseLoading(true)
      void loadConfirmPreparationWarehouses(confirmModalOrder)
      queueMicrotask(() => {
        void prefetchStockForConfirm(confirmModalOrder, seq, {
          deliveryUiOption: opt,
          deliveryType: deliveryOptionToType(opt),
        })
      })
    },
    [
      confirmModalOrder,
      token,
      selectedShopDomain,
      loadConfirmPreparationWarehouses,
      prefetchStockForConfirm,
    ],
  )

  return {
    confirmModalOrder,
    confirmOpenSeq,
    confirmError,
    confirmInsufficientStock,
    confirmStockPreviewLoading,
    confirmWarehouseOptions,
    confirmWarehouseLoading,
    codBlacklistWarn,
    confirmModalDeliveryUiOptions,
    confirmModalDeliveryForcedOption,
    openConfirmOrderModal,
    scheduleStockPreviewWarm,
    submitConfirmModal,
    closeConfirmModal,
    dismissBlacklistWarn: () => setCodBlacklistWarn(null),
    onDeliveryModeForStockPreview,
  }
}
