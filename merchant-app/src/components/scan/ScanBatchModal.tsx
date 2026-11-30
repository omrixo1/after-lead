import { formatMoney, shortScanRaw } from '@afterlead/shared'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { Link } from 'react-router-dom'
import { Camera, ScanLine, X } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { QrCameraPane } from '@/components/scan/QrCameraPane'
import {
  parseScanRaw,
  scanRowRefLabel,
  userFacingScanError,
} from '@/components/scan/parse-scan-raw'
import { ScanModalErrorBoundary } from '@/components/scan/ScanModalErrorBoundary'
import { useScanWedge } from '@/components/scan/useScanWedge'
import {
  completeWmsPack,
  confirmWmsPackLine,
  fetchInventorySettings,
  markWmsPackMissing,
  scanWmsPack,
  startWmsPack,
  type WmsPackVerification,
} from '@/lib/inventory-api'
import { scanBeep } from '@/lib/scan-sounds'
import {
  downloadManifestPdf,
  downloadPdfBlob,
  fetchShippingSettings,
  printLabelsFromClick,
  scanBatch,
  validateManifest,
  verifyScan,
  type ScanBatchAction,
  type ScanVerification,
  type ScanVerifyResult,
} from '@/lib/shipping-api'
import {
  addLotToManifest,
  attachOrdersToLot,
  closeShipmentLot,
  createShipmentLot,
  ensureLotForOrder,
  fetchLotPrintData,
  getShipmentLot,
  verifyLotContents,
  type ShipmentLotRow,
} from '@/lib/shipping-lots-api'
import { ApiError } from '@/lib/api'
import { buildLotLabelHtml, printLotLabelHtml } from '@/print/build-lot-label-html'
import { WmsPackPanel } from '@/components/wms/WmsPackPanel'
import { ActionFooter } from '@/components/ui/action-footer'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { toast, useFreshIds, useRetainedValue } from '@afterlead/ui'
import { getAppLocale, translate, useI18n, type MessageKey } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { governorateLabel } from '@/lib/governorate-labels'
import { localizeScanVerify } from '@/lib/scan-verify-text'
import { apiMessageText } from '@/lib/api-text'

export type ScanBatchRow = ScanVerifyResult & {
  id: string
  at: number
  flash?: boolean
}

type Mode = 'pack' | 'manifest' | 'returns'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: Mode
  /** Manifeste cible (mode manifest). */
  manifestId?: string | null
  /** Précharge un lot (scan enlèvement depuis la page Lots / Prêt). */
  seedLotId?: string | null
  /** Imprimer le PDF manifeste après validation (défaut true en mode manifest). */
  printManifestPdfOnValidate?: boolean
  /** Lignes persistées entre ouvertures (même session). */
  rows: ScanBatchRow[]
  onRowsChange: Dispatch<SetStateAction<ScanBatchRow[]>>
  onApplied?: (info: { action: ScanBatchAction; okCount: number }) => void
  onValidatedPickup?: (info: { manifestId: string; ok: boolean }) => void
}

function verificationLabel(v: ScanVerification, message: string, t: (key: MessageKey) => string) {
  switch (v) {
    case 'ok':
      return { text: '✓ OK', tone: 'ok' as const }
    case 'lot':
      return { text: message || t('scanUi.verify.lot'), tone: 'ok' as const }
    case 'already_ready':
      return { text: message || t('scanUi.verify.alreadyReady'), tone: 'warn' as const }
    case 'revoked':
      return { text: message || t('scanUi.verify.revoked'), tone: 'err' as const }
    case 'cancelled':
      return { text: message || t('scanUi.verify.cancelled'), tone: 'err' as const }
    case 'wrong_status':
      return { text: message, tone: 'err' as const }
    case 'other_workspace':
      return { text: message || t('scanUi.verify.otherWorkspace'), tone: 'err' as const }
    case 'label_stale':
      return { text: message || t('scanUi.verify.labelStale'), tone: 'err' as const }
    default:
      return { text: message || t('scanUi.verify.unknown'), tone: 'err' as const }
  }
}

function money(total?: number, currency?: string) {
  if (total == null) return '—'
  return formatMoney(total, currency || 'TND')
}

export function ScanBatchModal({
  open,
  onOpenChange,
  mode,
  manifestId,
  seedLotId = null,
  printManifestPdfOnValidate = true,
  rows,
  onRowsChange,
  onApplied,
  onValidatedPickup,
}: Props) {
  const { token, user } = useAuth()
  const { t, locale } = useI18n()
  const showLotsAdminHint = canManageApps(user)
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState(false)
  const [statusMsg, setStatusMsg] = useState(() => t('scanUi.scanParcels'))
  /** The scanned value of an unrecognised code (small grey line under the message). */
  const [unknownRaw, setUnknownRaw] = useState<{ msg: string; raw: string } | null>(null)
  const [flashZone, setFlashZone] = useState<'ok' | 'warn' | 'err' | null>(null)
  const freshRowIds = useFreshIds(rows.map((r) => r.id))
  const [cancelBlock, setCancelBlock] = useState<ScanBatchRow | null>(null)
  const [confirmClose, setConfirmClose] = useState(false)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const [lotsEnabled, setLotsEnabled] = useState(false)
  const [lotsCapacityLimited, setLotsCapacityLimited] = useState(true)
  const [lotsDefaultCapacity, setLotsDefaultCapacity] = useState(30)
  const [verifyRequiredOnPickup, setVerifyRequiredOnPickup] = useState(false)
  const [currentLot, setCurrentLot] = useState<ShipmentLotRow | null>(null)
  const [lotNotice, setLotNotice] = useState<string | null>(null)
  const [newLotPrompt, setNewLotPrompt] = useState(false)
  const [newLotCapacity, setNewLotCapacity] = useState('')
  /** Lots ajoutés au manifeste (pour « Vérifier le contenu »). */
  const [manifestLots, setManifestLots] = useState<
    Array<{ lotId: string; ref: string; orderIds: string[]; verified?: boolean }>
  >([])
  const [verifyLotId, setVerifyLotId] = useState<string | null>(null)
  const [verifyScanned, setVerifyScanned] = useState<string[]>([])
  const [verifyResult, setVerifyResult] = useState<string | null>(null)
  const [capacityFull, setCapacityFull] = useState<{
    lot: ShipmentLotRow
    pendingOrderId: string | null
  } | null>(null)
  const [closeLotPrompt, setCloseLotPrompt] = useState(false)
  const [closeLotBoxCount, setCloseLotBoxCount] = useState(1)
  const seededLotRef = useRef<string | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const cancelBlockShown = useRetainedValue(cancelBlock)
  const capacityFullShown = useRetainedValue(capacityFull)
  const closeLotShown = useRetainedValue(closeLotPrompt ? currentLot : null)

  function offerBordereaux(ref: string, orderIds: string[]) {
    toast.info(t('lots.printBordereauxToast', { ref }), {
      durationMs: 12000,
      action: {
        label: t('lots.reprintAllLabels'),
        onClick: () => {
          if (!token) return
          setBusy(true)
          void printLabelsFromClick(token, orderIds)
            .then(() => setLotNotice(t('lots.bordereauxPrinted')))
            .catch((e) =>
              setLotNotice(e instanceof Error ? e.message : t('scanUi.printFailed')),
            )
            .finally(() => setBusy(false))
        },
      },
    })
  }
  const [packVerifyEnabled, setPackVerifyEnabled] = useState(false)
  const [activePack, setActivePack] = useState<WmsPackVerification | null>(null)
  const { access, can } = useMyAccess(token)
  const canManualConfirm = Boolean(access?.isAdmin || can('inventory.adjust'))
  const [activePackOrder, setActivePackOrder] = useState<ScanVerifyResult | null>(null)
  const [packWrong, setPackWrong] = useState(false)

  useEffect(() => {
    if (!open || !token) return
    if (mode !== 'pack' && mode !== 'manifest') return
    let cancelled = false
    if (mode === 'pack') {
      void fetchInventorySettings(token)
        .then((s) => {
          if (cancelled) return
          setPackVerifyEnabled(Boolean(s.wmsPackVerify))
        })
        .catch(() => {
          if (!cancelled) setPackVerifyEnabled(false)
        })
    } else {
      setPackVerifyEnabled(false)
      setActivePack(null)
      setActivePackOrder(null)
    }
    void fetchShippingSettings(token)
      .then((s) => {
        if (cancelled) return
        setLotsEnabled(s.lotsEnabled === true)
        setLotsCapacityLimited(s.lotsCapacityLimited !== false)
        setLotsDefaultCapacity(
          s.lotsDefaultCapacity != null && Number.isFinite(s.lotsDefaultCapacity)
            ? Math.max(1, Math.min(500, s.lotsDefaultCapacity))
            : 30,
        )
        setVerifyRequiredOnPickup(s.lotsVerifyRequiredOnPickup === true)
      })
      .catch(() => {
        if (cancelled) return
        setLotsEnabled(false)
        setLotsCapacityLimited(true)
        setLotsDefaultCapacity(30)
        setVerifyRequiredOnPickup(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, token, mode])

  /** Précharge un lot dans le scan enlèvement (depuis Lots / Prêt à expédier). */
  useEffect(() => {
    if (!open || mode !== 'manifest' || !token || !manifestId || !seedLotId) return
    if (seededLotRef.current === seedLotId) return
    seededLotRef.current = seedLotId
    let cancelled = false
    const tr = (key: MessageKey, vars?: Record<string, string | number>) => translate(getAppLocale(), key, vars)
    void addLotToManifest(token, manifestId, seedLotId)
      .then((added) => {
        if (cancelled) return
        scanBeep(added.failed.length ? 'warn' : 'ok')
        const note = [
          tr('scanUi.lotAdded', { ref: added.ref, ok: added.ok.length, total: added.total }),
          added.failed.length ? tr('scanUi.failedCount', { count: added.failed.length }) : null,
        ]
          .filter(Boolean)
          .join(' · ')
        setStatusMsg(note)
        setActionNotice(note)
        setManifestLots((prev) =>
          prev.some((l) => l.lotId === added.lotId)
            ? prev
            : [
                ...prev,
                {
                  lotId: added.lotId,
                  ref: added.ref,
                  orderIds: added.ok.map((o) => o.orderId),
                },
              ],
        )
        const lotRow: ScanBatchRow = {
          verification: 'lot',
          message: note,
          raw: added.ref,
          lotId: added.lotId,
          lotRef: added.ref,
          id: `lot-${added.lotId}`,
          at: Date.now(),
          externalNumber: added.ref,
          customerName: tr('lots.parcelsCount', { count: added.ok.length }),
        }
        onRowsChange((prev) => [
          lotRow,
          ...prev.filter((r) => r.lotId !== added.lotId),
        ])
        onApplied?.({ action: 'add_to_manifest', okCount: added.ok.length })
      })
      .catch((e) => {
        if (cancelled) return
        setActionNotice(userFacingScanError(e))
      })
    return () => {
      cancelled = true
    }
  }, [open, mode, token, manifestId, seedLotId, onRowsChange, onApplied])

  useEffect(() => {
    if (!open) seededLotRef.current = null
  }, [open])
  const processRawRef = useRef<(raw: string, opts?: { force?: boolean }) => void>(
    () => undefined,
  )
  const inFlightRef = useRef(false)
  const lastDecodedRef = useRef<{ key: string; at: number }>({ key: '', at: 0 })

  const counts = useMemo(() => {
    let ok = 0
    let dupFlash = 0
    let errors = 0
    for (const r of rows) {
      if (r.verification === 'ok') ok += 1
      else if (r.verification === 'already_ready') dupFlash += 1
      else errors += 1
    }
    return { scanned: rows.length, ok, errors, other: dupFlash }
  }, [rows])

  const okIds = useMemo(
    () => rows.filter((r) => r.verification === 'ok' && r.orderId).map((r) => r.orderId!),
    [rows],
  )
  const ignored = rows.length - okIds.length

  const addOrFlash = useCallback(
    (res: ScanVerifyResult) => {
      // A code that matches no parcel: ONE message (the big zone), the scanned value small underneath. No list line.
      if (
        !res.orderId &&
        !res.lotId &&
        (res.verification === 'not_found' || res.verification === 'other_workspace')
      ) {
        scanBeep('err')
        setFlashZone('err')
        setStatusMsg(res.message)
        setUnknownRaw({ msg: res.message, raw: shortScanRaw(res.raw) })
        window.setTimeout(() => setFlashZone(null), 700)
        return
      }
      if (res.verification === 'cancelled') {
        scanBeep('err')
        const row: ScanBatchRow = {
          ...res,
          id: `c-${Date.now()}`,
          at: Date.now(),
        }
        setCancelBlock(row)
        onRowsChange((prev) => [row, ...prev.filter((r) => r.orderId !== res.orderId)])
        setFlashZone('err')
        setStatusMsg(res.message)
        return
      }

      // Doublon uniquement si une ligne OK existe déjà pour cette commande.
      if (
        res.orderId &&
        rows.some((r) => r.orderId === res.orderId && r.verification === 'ok')
      ) {
        scanBeep('double')
        setFlashZone('warn')
        setStatusMsg(t('scanUi.duplicate'))
        onRowsChange((prev) =>
          prev.map((r) =>
            r.orderId === res.orderId && r.verification === 'ok'
              ? { ...r, flash: true, message: t('scanUi.duplicate') }
              : r,
          ),
        )
        window.setTimeout(() => {
          onRowsChange((prev) =>
            prev.map((r) =>
              r.orderId === res.orderId ? { ...r, flash: false } : r,
            ),
          )
        }, 800)
        return
      }

      if (res.verification === 'ok') {
        scanBeep('ok')
        setFlashZone('ok')
        if (lotsEnabled && mode === 'pack' && res.orderId && token) {
          void ensureLotForOrder(token, {
            orderId: res.orderId,
            preferredLotId: currentLot?.id,
          })
            .then((lot) => {
              setCurrentLot(lot)
              setLotNotice(null)
            })
            .catch((e) => {
              const msg =
                e instanceof ApiError
                  ? e.message
                  : e instanceof Error
                    ? e.message
                    : t('scanUi.lotUnavailable')
              setLotNotice(msg)
              if (/capacité|LOT_CAPACITY/i.test(msg) && currentLot) {
                setStatusMsg(msg)
                setCapacityFull({ lot: currentLot, pendingOrderId: res.orderId ?? null })
              }
            })
        }
      } else if (res.verification === 'already_ready') {
        scanBeep('warn')
        setFlashZone('warn')
      } else {
        scanBeep('err')
        setFlashZone('err')
      }
      setStatusMsg(res.message)

      // Ligne en erreur (ou déjà présente hors OK) → mettre à jour sur place.
      if (res.orderId && rows.some((r) => r.orderId === res.orderId)) {
        onRowsChange((prev) =>
          prev.map((r) =>
            r.orderId === res.orderId
              ? {
                  ...r,
                  ...res,
                  id: r.id,
                  at: Date.now(),
                  flash: false,
                }
              : r,
          ),
        )
        window.setTimeout(() => setFlashZone(null), 700)
        return
      }

      const row: ScanBatchRow = {
        ...res,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        at: Date.now(),
      }
      onRowsChange((prev) => [row, ...prev])
      window.setTimeout(() => setFlashZone(null), 700)
    },
    [onRowsChange, rows, lotsEnabled, mode, token, currentLot?.id, t],
  )

  /** Line action (missing / +1 without scan): auto-close the pack when every line is resolved. */
  function runPackLineAction(action: Promise<WmsPackVerification>, fallbackMsg: string) {
    const order = activePackOrder
    if (!token || !order?.orderId) return
    void action
      .then(async (pack) => {
        setActivePack(pack)
        if (!pack.allDone) return
        const donePack = await completeWmsPack(token, order.orderId!)
        setActivePack(donePack)
        if (donePack.status === 'PASSED') {
          addOrFlash(order)
          setActivePack(null)
          setActivePackOrder(null)
          setStatusMsg(t('scanUi.packOk'))
          scanBeep('ok')
        }
      })
      .catch((e) => {
        setStatusMsg(e instanceof Error ? e.message : fallbackMsg)
        scanBeep('err')
      })
  }

  const processRaw = useCallback(
    async (raw: string, opts?: { force?: boolean }) => {
      if (!token || !open) return
      const parsed = parseScanRaw(raw)
      const dedupeKey =
        parsed.lotToken ||
        parsed.orderToken ||
        parsed.manifestToken ||
        parsed.lookup ||
        raw.trim()
      const now = Date.now()
      if (
        !opts?.force &&
        dedupeKey &&
        dedupeKey === lastDecodedRef.current.key &&
        now - lastDecodedRef.current.at < 1500
      ) {
        return
      }
      // Ref (pas React state) : la caméra peut décoder 10× avant le re-render de `busy`.
      if (inFlightRef.current) return
      inFlightRef.current = true
      lastDecodedRef.current = { key: dedupeKey, at: now }
      setBusy(true)
      try {
        // Colisage WMS en cours : les scans suivants sont des articles.
        if (mode === 'pack' && packVerifyEnabled && activePack && activePackOrder?.orderId) {
          const scanRes = await scanWmsPack(token, activePackOrder.orderId, raw)
          setActivePack(scanRes.pack)
          if (scanRes.ok) {
            scanBeep('ok')
            setFlashZone('ok')
            setPackWrong(false)
            setStatusMsg(apiMessageText(scanRes, getAppLocale(), t))
            if (scanRes.pack.allDone) {
              try {
                const done = await completeWmsPack(token, activePackOrder.orderId)
                setActivePack(done)
                if (done.status === 'PASSED') {
                  addOrFlash(activePackOrder)
                  setActivePack(null)
                  setActivePackOrder(null)
                  setStatusMsg(t('scanUi.packOk'))
                  scanBeep('ok')
                }
              } catch (e) {
                setStatusMsg(e instanceof Error ? e.message : t('scanUi.packCloseRefused'))
                scanBeep('warn')
                setFlashZone('warn')
              }
            }
          } else {
            scanBeep('err')
            setFlashZone('err')
            setPackWrong(scanRes.code === 'WRONG_ITEM')
            setStatusMsg(apiMessageText(scanRes, getAppLocale(), t))
          }
          return
        }

        // Mode vérification contenu d’un lot : on accumulate les scans commande.
        if (mode === 'manifest' && verifyLotId && !parsed.lotToken) {
          const res = localizeScanVerify(await verifyScan(token, { raw, context: mode }), t)
          if (res.verification === 'ok' && res.orderId) {
            setVerifyScanned((prev) =>
              prev.includes(res.orderId!) ? prev : [...prev, res.orderId!],
            )
            scanBeep('ok')
            setFlashZone('ok')
            setStatusMsg(t('scanUi.lotCheckScan', { ref: res.externalNumber || res.orderId }))
          } else {
            addOrFlash(res)
          }
          return
        }

        const res = localizeScanVerify(await verifyScan(token, { raw, context: mode }), t)

        // En préparation + pack verify : bordereau → checklist articles avant lot.
        if (
          mode === 'pack' &&
          packVerifyEnabled &&
          res.verification === 'ok' &&
          res.orderId
        ) {
          try {
            const pack = await startWmsPack(token, res.orderId)
            if (pack.status === 'PASSED') {
              addOrFlash(res)
              return
            }
            setActivePack(pack)
            setActivePackOrder(res)
            setPackWrong(false)
            scanBeep('ok')
            setFlashZone('ok')
            setStatusMsg(
              t('scanUi.packScanItems', { ref: res.externalNumber || res.orderId.slice(-6) }),
            )
            return
          } catch (e) {
            // WMS off / erreur → flux scan classique.
            if (import.meta.env.DEV) console.warn('[pack start]', e)
          }
        }

        // Manifeste : QR lot → ajoute toutes les commandes immédiatement.
        if (mode === 'manifest' && res.verification === 'lot' && res.lotId && manifestId) {
          try {
            const added = await addLotToManifest(token, manifestId, res.lotId)
            scanBeep(added.failed.length ? 'warn' : 'ok')
            setFlashZone(added.failed.length ? 'warn' : 'ok')
            const note = [
              t('scanUi.lotAdded', { ref: added.ref, ok: added.ok.length, total: added.total }),
              added.failed.length ? t('scanUi.failedCount', { count: added.failed.length }) : null,
            ]
              .filter(Boolean)
              .join(' · ')
            setStatusMsg(note)
            setActionNotice(note)
            setManifestLots((prev) =>
              prev.some((l) => l.lotId === added.lotId)
                ? prev
                : [
                    ...prev,
                    {
                      lotId: added.lotId,
                      ref: added.ref,
                      orderIds: added.ok.map((o) => o.orderId),
                    },
                  ],
            )
            // Affiche une ligne résumé lot + retire les commandes déjà listées.
            const lotRow: ScanBatchRow = {
              ...res,
              id: `lot-${added.lotId}`,
              at: Date.now(),
              externalNumber: added.ref,
              customerName: t('lots.parcelsCount', { count: added.ok.length }),
              message: note,
            }
            onRowsChange((prev) => {
              const withoutDupOrders = prev.filter(
                (r) => !r.orderId || !added.ok.some((o) => o.orderId === r.orderId),
              )
              return [lotRow, ...withoutDupOrders.filter((r) => r.lotId !== added.lotId)]
            })
            onApplied?.({ action: 'add_to_manifest', okCount: added.ok.length })
          } catch (e) {
            scanBeep('err')
            setFlashZone('err')
            setStatusMsg(userFacingScanError(e))
          }
          return
        }

        addOrFlash(res)
      } catch (e) {
        if (import.meta.env.DEV) console.warn('[scan verify]', e)
        addOrFlash({
          verification: 'not_found',
          message: userFacingScanError(e),
          raw,
        })
      } finally {
        inFlightRef.current = false
        setBusy(false)
      }
    },
    [
      addOrFlash,
      mode,
      open,
      token,
      manifestId,
      verifyLotId,
      onApplied,
      onRowsChange,
      packVerifyEnabled,
      activePack,
      activePackOrder,
      t,
    ],
  )

  processRawRef.current = processRaw
  useScanWedge({ enabled: open, onScan: (raw) => void processRawRef.current(raw) })

  function requestClose() {
    const pendingOk = rows.some((r) => r.verification === 'ok')
    if (pendingOk) setConfirmClose(true)
    else onOpenChange(false)
  }

  async function runAction(
    action: ScanBatchAction,
    extra?: { createManifest?: boolean; returnMode?: 'RETURN_IN' | 'DAMAGED'; orderIds?: string[] },
  ) {
    const ids = extra?.orderIds ?? okIds
    if (!token || ids.length === 0) return
    setBusy(true)
    setActionNotice(null)
    const busyWatch = window.setTimeout(() => setBusy(false), 15_000)
    try {
      const res = await scanBatch(token, {
        action,
        orderIds: ids,
        manifestId: manifestId ?? undefined,
        createManifest: extra?.createManifest,
        returnMode: extra?.returnMode,
      })
      if (res.printLabels) {
        // Server-built PDF in a new tab (no hidden-iframe print).
        await printLabelsFromClick(
          token,
          res.printLabels.labels.map((l) => l.orderId),
        )
      } else if (res.pdfBase64) {
        const bin = Uint8Array.from(atob(res.pdfBase64), (c) => c.charCodeAt(0))
        downloadPdfBlob(new Blob([bin], { type: 'application/pdf' }), 'bordereaux.pdf')
      }
      const note = [
        `${res.ok.length} OK`,
        res.failed.length ? t('scanUi.failedCount', { count: res.failed.length }) : null,
        ignored > 0 ? t('scanUi.ignoredLines', { count: ignored }) : null,
      ]
        .filter(Boolean)
        .join(' · ')
      setActionNotice(note)
      if (res.ok.length) {
        if (action === 'mark_ready' && lotsEnabled && currentLot && token) {
          try {
            const lot = await attachOrdersToLot(token, currentLot.id, {
              orderIds: res.ok.map((o) => o.orderId),
              markReady: false,
            })
            setCurrentLot(lot)
          } catch (e) {
            setLotNotice(e instanceof Error ? e.message : t('scanUi.lotAttachFailed'))
          }
        }
        const done = new Set(res.ok.map((o) => o.orderId))
        onRowsChange((prev) => prev.filter((r) => !r.orderId || !done.has(r.orderId)))
        onApplied?.({ action, okCount: res.ok.length })
      }
      return res
    } catch (e) {
      setActionNotice(e instanceof Error ? e.message : t('common.error'))
      return null
    } finally {
      window.clearTimeout(busyWatch)
      setBusy(false)
    }
  }

  async function validatePickupAndMaybePrint() {
    if (!token || !manifestId) return
    setBusy(true)
    setActionNotice(null)
    try {
      if (verifyRequiredOnPickup && manifestLots.some((l) => !l.verified)) {
        setActionNotice(t('scanUi.verifyLotsFirst'))
        scanBeep('warn')
        return
      }
      const res = await validateManifest(token, manifestId)
      if (res.validated) {
        setActionNotice(t('orders.pickupValidated'))
        scanBeep('ok')
        if (printManifestPdfOnValidate) {
          try {
            const blob = await downloadManifestPdf(token, manifestId)
            downloadPdfBlob(blob, 'bordereau-remise.pdf')
          } catch {
            /* PDF optionnel — validation déjà OK */
          }
        }
        onValidatedPickup?.({ manifestId, ok: true })
        onRowsChange([])
        setManifestLots([])
      } else {
        const fails = res.results.filter((r) => !r.ok)
        setActionNotice(t('scanUi.partialValidation', { count: fails.length }))
        scanBeep('warn')
        onValidatedPickup?.({ manifestId, ok: false })
      }
    } catch (e) {
      setActionNotice(e instanceof Error ? e.message : t('scanUi.validationFailed'))
      scanBeep('err')
    } finally {
      setBusy(false)
    }
  }

  /** PACKING → READY puis nouveau manifeste (même lot d’IDs). */
  async function packThenManifest() {
    const ids = [...okIds]
    if (!token || ids.length === 0) return
    setBusy(true)
    setActionNotice(null)
    try {
      const ready = await scanBatch(token, { action: 'mark_ready', orderIds: ids })
      const added = await scanBatch(token, {
        action: 'add_to_manifest',
        orderIds: ready.ok.map((o) => o.orderId),
        createManifest: true,
      })
      const done = new Set(added.ok.map((o) => o.orderId))
      onRowsChange((prev) => prev.filter((r) => !r.orderId || !done.has(r.orderId)))
      setActionNotice(
        [
          t('scanUi.toManifest', { count: added.ok.length }),
          added.failed.length ? t('scanUi.failedCount', { count: added.failed.length }) : null,
          ignored > 0 ? t('scanUi.ignoredCount', { count: ignored }) : null,
        ]
          .filter(Boolean)
          .join(' · '),
      )
      onApplied?.({ action: 'add_to_manifest', okCount: added.ok.length })
    } catch (e) {
      setActionNotice(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  function exportCsv() {
    const header = ['ref', 'client', 'phone', 'gov', 'products', 'total', 'status', 'verification', 'raw']
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          JSON.stringify(r.externalNumber ?? ''),
          JSON.stringify(r.customerName ?? ''),
          JSON.stringify(r.phone ?? ''),
          JSON.stringify(r.governorate ?? ''),
          JSON.stringify(r.productsSummary ?? ''),
          r.total ?? '',
          JSON.stringify(r.statusLabel ?? r.status ?? ''),
          JSON.stringify(r.verification),
          JSON.stringify(r.raw),
        ].join(','),
      ),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `scan-batch-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }

  async function finishLotVerify() {
    if (!token || !verifyLotId) return
    setBusy(true)
    try {
      const res = await verifyLotContents(token, verifyLotId, verifyScanned, {
        detachMissing: true,
        manifestId: manifestId ?? undefined,
      })
      const msg = res.complete
        ? t('scanUi.lotComplete', { ref: res.ref })
        : `${t('scanUi.lotMissingDetached', { ref: res.ref, count: res.detached.length })}${res.alert ? ` — ${res.alert}` : ''}`
      setVerifyResult(msg)
      setActionNotice(msg)
      setStatusMsg(msg)
      if (!res.complete) scanBeep('warn')
      else scanBeep('ok')
      setVerifyLotId(null)
      setVerifyScanned([])
      setManifestLots((prev) =>
        prev.map((l) =>
          l.lotId === res.lotId
            ? {
                ...l,
                verified: true,
                orderIds: l.orderIds.filter(
                  (id) => !res.detached.some((d) => d.id === id),
                ),
              }
            : l,
        ),
      )
    } catch (e) {
      setActionNotice(userFacingScanError(e))
    } finally {
      setBusy(false)
    }
  }

  const batchFooter = useMemo(() => {
    const exportMore = {
      id: 'export',
      label: t('scanUi.exportList'),
      disabled: rows.length === 0,
      onSelect: exportCsv,
    }
    const clearMore = {
      id: 'clear',
      label: t('scanUi.clearList'),
      disabled: rows.length === 0,
      destructive: true,
      needsConfirm: true,
      confirmTitle: t('scanUi.clearList'),
      confirmDescription: t('scanUi.clearListConfirm'),
      onSelect: () => onRowsChange([]),
    }

    if (mode === 'pack') {
      return {
        primary: {
          id: 'mark_ready',
          label: t('scanUi.markReady', { count: okIds.length }),
          disabled: busy || okIds.length === 0,
          onSelect: () => void runAction('mark_ready'),
        },
        secondary: {
          id: 'reprint',
          label: t('scanUi.reprintLabels', { count: okIds.length }),
          disabled: busy || okIds.length === 0,
          onSelect: () => void runAction('reprint'),
        },
        more: [
          {
            id: 'manifest',
            label: t('scanUi.addToAManifest'),
            disabled: busy || okIds.length === 0,
            onSelect: () => void packThenManifest(),
          },
          exportMore,
          clearMore,
        ],
      }
    }

    if (mode === 'manifest') {
      const more = [
        ...(verifyLotId
          ? [
              {
                id: 'finish_verify',
                label: t('scanUi.finishCheck', { count: verifyScanned.length }),
                disabled: busy || !token,
                onSelect: () => void finishLotVerify(),
              },
            ]
          : []),
        exportMore,
        clearMore,
      ]
      return {
        primary: {
          id: 'validate',
          label: t('orders.validatePickup'),
          disabled:
            busy || !manifestId || (okIds.length === 0 && manifestLots.length === 0),
          onSelect: () => void validatePickupAndMaybePrint(),
        },
        secondary: {
          id: 'add_manifest',
          label: t('scanUi.addToManifest', { count: okIds.length }),
          disabled: busy || okIds.length === 0 || !manifestId,
          onSelect: () => void runAction('add_to_manifest'),
        },
        more,
      }
    }

    return {
      primary: {
        id: 'return_in',
        label: t('scanUi.returnRestock', { count: okIds.length }),
        disabled: busy || okIds.length === 0,
        onSelect: () => void runAction('receive_return', { returnMode: 'RETURN_IN' }),
      },
      secondary: null,
      more: [
        {
          id: 'return_damaged',
          label: t('scanUi.returnDamaged', { count: okIds.length }),
          disabled: busy || okIds.length === 0,
          destructive: true,
          needsConfirm: true,
          confirmTitle: t('scanUi.returnDamagedTitle'),
          confirmDescription: t('scanUi.returnDamagedConfirm'),
          onSelect: () => void runAction('receive_return', { returnMode: 'DAMAGED' }),
        },
        exportMore,
        clearMore,
      ],
    }
  }, [
    mode,
    busy,
    okIds.length,
    rows.length,
    manifestId,
    manifestLots.length,
    verifyLotId,
    verifyScanned.length,
    token,
    t,
    onRowsChange,
  ])

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : requestClose())}>
      <DialogContent
        ref={contentRef}
        overlayClassName="z-[90] bg-black/50"
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          contentRef.current?.focus()
        }}
        onInteractOutside={(e) => e.preventDefault()}
        className="z-[90] h-dvh max-h-dvh w-screen max-w-none rounded-none border-0 bg-surface-2 shadow-2xl sm:h-[90vh] sm:max-h-[90vh] sm:w-[90vw] sm:max-w-[90vw] sm:rounded-2xl sm:border sm:border-neutral-200 dark:sm:border-white/10"
      >
        <ScanModalErrorBoundary rows={rows} onRetry={() => setCamera(false)}>
        {/* Header */}
        <div className="flex shrink-0 items-center gap-2 border-b border-neutral-200 px-4 py-3 dark:border-white/10">
          <ScanLine className="size-5" />
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-[15px] font-semibold tracking-normal">
              {mode === 'pack'
                ? t('scanUi.titlePack')
                : mode === 'manifest'
                  ? t('orders.scanPickupTitle')
                  : t('scanUi.titleReturns')}
            </DialogTitle>
            <DialogDescription className="text-[12px] tabular-nums text-neutral-500">
              {t('scanUi.countScanned', { count: counts.scanned })}
              {counts.other ? ` · ${t('scanUi.countAlreadyReady', { count: counts.other })}` : ''}
              {counts.errors ? ` · ${t('scanUi.countErrors', { count: counts.errors })}` : ''}
              {' · '}
              {counts.ok} OK
            </DialogDescription>
            {mode === 'pack' && lotsEnabled ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px]">
                <span className="rounded-md bg-neutral-100 px-2 py-0.5 font-medium dark:bg-white/10">
                  {currentLot
                    ? t('scanUi.currentLot', {
                        ref: currentLot.ref,
                        carrier: currentLot.carrierName || t('scanUi.noCarrier'),
                        warehouse: currentLot.warehouseName || '—',
                        count:
                          currentLot.capacity == null || currentLot.capacity <= 0
                            ? t('lots.parcelsCount', { count: currentLot.orderCount })
                            : t('scanUi.lotFill', { count: currentLot.orderCount, capacity: currentLot.capacity }),
                      })
                    : t('lots.headerNone')}
                </span>
                <button
                  type="button"
                  disabled={busy || !token}
                  className="rounded-md border border-neutral-200 px-2 py-0.5 dark:border-white/10"
                  onClick={() => {
                    setNewLotCapacity(
                      lotsCapacityLimited ? String(lotsDefaultCapacity) : '',
                    )
                    setNewLotPrompt(true)
                  }}
                >
                  {t('scanUi.newLot')}
                </button>
                <button
                  type="button"
                  disabled={busy || !token || !currentLot}
                  className="rounded-md border border-neutral-200 px-2 py-0.5 dark:border-white/10"
                  onClick={() => {
                    if (!currentLot) return
                    setCloseLotBoxCount(Math.max(1, currentLot.boxCount || 1))
                    setCloseLotPrompt(true)
                  }}
                >
                  {t('scanUi.closeLot')}
                </button>
                {lotNotice ? <span className="text-amber-700 dark:text-amber-300">{lotNotice}</span> : null}
              </div>
            ) : null}
            {mode === 'pack' && !lotsEnabled && showLotsAdminHint ? (
              <p className="mt-1.5 text-[11px] text-neutral-500">
                <Link
                  to="/app/settings/shipping"
                  className="font-medium text-sky-700 underline-offset-2 hover:underline dark:text-sky-300"
                >
                  {t('lots.scanLotsDisabledHint')}
                </Link>
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setCamera((v) => !v)}
          >
            <Camera className="size-3.5" />
            {camera ? t('common.close') : t('scanUi.camera')}
          </Button>
          <Button
            type="button"
            size="icon"
            variant="secondary"
            onClick={requestClose}
            aria-label={t('common.close')}
          >
            <X className="size-4" />
          </Button>
        </div>

        {/* Scan zone */}
        <div
          className={cn(
            'shrink-0 border-b px-4 py-4 text-center transition-colors dark:border-white/10',
            flashZone === 'ok' && 'motion-flash-ok bg-emerald-50 dark:bg-emerald-950/40',
            flashZone === 'warn' && 'motion-flash-warn bg-amber-50 dark:bg-amber-950/40',
            flashZone === 'err' && 'motion-flash-err motion-shake bg-red-50 dark:bg-red-950/40',
            !flashZone && 'bg-neutral-50 dark:bg-white/[0.03]',
          )}
        >
          <p
            className={cn(
              'text-[18px] font-semibold',
              packWrong
                ? 'text-red-700 dark:text-red-300'
                : 'text-neutral-900 dark:text-neutral-50',
            )}
          >
            {statusMsg}
          </p>
          {unknownRaw && unknownRaw.msg === statusMsg && unknownRaw.raw ? (
            <p className="mx-auto mt-1 max-w-full truncate font-mono text-[11px] text-neutral-500" dir="ltr">
              {unknownRaw.raw}
            </p>
          ) : null}
          <p className="mt-1 text-[12px] text-neutral-500">
            {t('scanUi.scannerActive')}
          </p>
          <QrCameraPane
            active={camera}
            elementId="scan-batch-qr-reader"
            onDecode={(decoded) => {
              void processRawRef.current(decoded)
            }}
            className="mx-auto mt-3 max-w-sm overflow-hidden rounded-xl bg-black"
          />
        </div>

        {mode === 'pack' && activePack && activePackOrder ? (
          <div className="shrink-0 border-b border-neutral-200 bg-surface-2 px-4 py-3 dark:border-white/10">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold">
                {t('scanUi.packChecklist', {
                  ref: activePackOrder.externalNumber || activePackOrder.orderId?.slice(-6) || '',
                })}
              </p>
              <button
                type="button"
                className="text-[12px] text-neutral-500 underline"
                onClick={() => {
                  setActivePack(null)
                  setActivePackOrder(null)
                  setPackWrong(false)
                  setStatusMsg(t('scanUi.scanParcels'))
                }}
              >
                {t('common.cancel')}
              </button>
            </div>
            <WmsPackPanel
              variant="embedded"
              pack={activePack}
              busy={busy}
              scan=""
              onScanChange={() => undefined}
              onScanSubmit={() => undefined}
              hideComplete
              hideScanInput
              onMarkMissing={(lineId, reason) => {
                if (!token || !activePackOrder.orderId) return
                runPackLineAction(
                  markWmsPackMissing(token, activePackOrder.orderId, lineId, reason),
                  t('scanUi.missingReasonRefused'),
                )
              }}
              onManualConfirm={
                canManualConfirm
                  ? (lineId) => {
                      if (!token || !activePackOrder.orderId) return
                      runPackLineAction(
                        confirmWmsPackLine(token, activePackOrder.orderId, lineId),
                        t('wms.st.err.confirm'),
                      )
                    }
                  : undefined
              }
              onComplete={() => undefined}
            />
          </div>
        ) : null}

        {/* Table */}
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[900px] text-left text-[12.5px]">
            <thead className="sticky top-0 z-[1] border-b border-neutral-200 bg-[#fafafa] text-[11px] uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-[#1a1a1a]">
              <tr>
                <th className="px-2 py-2 font-medium">#</th>
                <th className="px-2 py-2 font-medium">{t('scanUi.col.ref')}</th>
                <th className="px-2 py-2 font-medium">{t('scanUi.col.customer')}</th>
                <th className="px-2 py-2 font-medium">{t('scanUi.col.phone')}</th>
                <th className="px-2 py-2 font-medium">{t('scanUi.col.governorate')}</th>
                <th className="px-2 py-2 font-medium">{t('scanUi.col.products')}</th>
                <th className="px-2 py-2 text-end font-medium">{t('scanUi.col.total')}</th>
                <th className="px-2 py-2 font-medium">{t('scanUi.col.currentStatus')}</th>
                <th className="px-2 py-2 font-medium">{t('scanUi.col.verification')}</th>
                <th className="w-10 px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-3 py-10 text-center text-neutral-400">
                    {t('scanUi.empty')}
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => {
                  const v = verificationLabel(r.verification, r.message, t)
                  return (
                    <tr
                      key={r.id}
                      className={cn(
                        'border-b border-neutral-100 dark:border-white/5',
                        freshRowIds.has(r.id) && 'motion-row-enter',
                        r.flash && 'bg-amber-100 dark:bg-amber-950/50',
                        r.verification === 'ok' && 'bg-emerald-50/40 dark:bg-emerald-950/20',
                        (r.verification === 'cancelled' ||
                          r.verification === 'revoked' ||
                          r.verification === 'not_found' ||
                          r.verification === 'other_workspace' ||
                          r.verification === 'label_stale' ||
                          r.verification === 'wrong_status') &&
                          'bg-red-50/50 dark:bg-red-950/20',
                      )}
                    >
                      <td className="px-2 py-2 tabular-nums text-neutral-400">{rows.length - i}</td>
                      <td className="px-2 py-2 font-mono font-medium">{scanRowRefLabel(r)}</td>
                      <td className="max-w-[140px] truncate px-2 py-2">{r.customerName || '—'}</td>
                      <td className="px-2 py-2 tabular-nums">{r.phone || '—'}</td>
                      <td className="px-2 py-2">{governorateLabel(r.governorate, locale) || '—'}</td>
                      <td className="max-w-[180px] truncate px-2 py-2" title={r.productsSummary}>
                        {r.productsSummary || '—'}
                      </td>
                      <td className="px-2 py-2 text-end tabular-nums">{money(r.total, r.currency)}</td>
                      <td className="px-2 py-2">{r.statusLabel || '—'}</td>
                      <td
                        className={cn(
                          'px-2 py-2 font-medium',
                          v.tone === 'ok' && 'text-emerald-700 dark:text-emerald-300',
                          v.tone === 'warn' && 'text-amber-700 dark:text-amber-300',
                          v.tone === 'err' && 'text-red-700 dark:text-red-300',
                        )}
                      >
                        {v.text}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-1">
                          {r.verification === 'not_found' ||
                          r.verification === 'wrong_status' ||
                          r.verification === 'revoked' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void processRawRef.current(r.raw, { force: true })}
                              className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-neutral-700 underline-offset-2 hover:underline disabled:opacity-40 dark:text-neutral-200"
                            >
                              {t('scanUi.retry')}
                            </button>
                          ) : null}
                          {r.orderId ? (
                            <button
                              type="button"
                              className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-neutral-700 underline-offset-2 hover:underline dark:text-neutral-200"
                              onClick={() => {
                                window.location.assign(
                                  `/app/orders?order=${encodeURIComponent(r.orderId!)}`,
                                )
                              }}
                            >
                              {t('scanUi.view')}
                            </button>
                          ) : null}
                          {r.orderId || r.raw ? (
                            <button
                              type="button"
                              className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-neutral-700 underline-offset-2 hover:underline dark:text-neutral-200"
                              onClick={() => {
                                window.dispatchEvent(
                                  new CustomEvent('erp:open-package-lookup', {
                                    detail: {
                                      code: r.raw || r.externalNumber || r.orderId,
                                    },
                                  }),
                                )
                              }}
                            >
                              {t('scanUi.identify')}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            aria-label={t('scanUi.remove')}
                            onClick={() => onRowsChange((prev) => prev.filter((x) => x.id !== r.id))}
                            className="inline-flex size-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 dark:hover:bg-white/10"
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {(ignored > 0 && okIds.length > 0) ||
        actionNotice ||
        (mode === 'manifest' &&
          (verifyRequiredOnPickup ||
            manifestLots.length > 0 ||
            verifyResult)) ? (
          <div className="shrink-0 space-y-2 border-t border-neutral-200 px-4 py-2 dark:border-white/10">
            {ignored > 0 && okIds.length > 0 ? (
              <p className="text-[11px] text-neutral-500">
                {t('scanUi.ignoredNotOk', { count: ignored })}
              </p>
            ) : null}
            {actionNotice ? (
              <p className="text-[12px] font-medium text-neutral-700 dark:text-neutral-200">
                {actionNotice}
              </p>
            ) : null}
            {mode === 'manifest' ? (
              <>
                {verifyRequiredOnPickup && manifestLots.length > 0 ? (
                  <p className="text-[12px] text-amber-800 dark:text-amber-200">
                    {t('scanUi.contentCheckRequired')}
                    {manifestLots.some((l) => !l.verified) ? ` — ${t('scanUi.pending')}` : ' — OK'}
                  </p>
                ) : null}
                {manifestLots.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {manifestLots.map((lot) => (
                      <button
                        key={lot.lotId}
                        type="button"
                        disabled={busy || !token}
                        onClick={() => {
                          setVerifyLotId(lot.lotId)
                          setVerifyScanned([])
                          setVerifyResult(null)
                          setStatusMsg(t('scanUi.lotCheckStart', { ref: lot.ref }))
                        }}
                        className={cn(
                          'inline-flex h-9 items-center rounded-lg border px-3 text-[13px] font-medium disabled:opacity-40',
                          lot.verified
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-100'
                            : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100',
                        )}
                      >
                        {lot.verified ? '✓ ' : ''}{t('scanUi.checkContents', { ref: lot.ref })}
                      </button>
                    ))}
                  </div>
                ) : null}
                {verifyResult ? (
                  <p className="text-[12px] text-amber-800 dark:text-amber-200">{verifyResult}</p>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
        <ActionFooter
          primary={batchFooter.primary}
          secondary={batchFooter.secondary}
          more={batchFooter.more}
        />
        </ScanModalErrorBoundary>

      <Dialog open={cancelBlock != null} onOpenChange={(next) => !next && setCancelBlock(null)}>
        <DialogContent
          overlayClassName="z-[95] bg-red-950/90"
          className="z-[95] max-w-lg items-center border-0 bg-transparent p-6 text-center text-white shadow-none"
        >
          {cancelBlockShown ? (
            <>
              <DialogTitle className="text-[42px] font-black tracking-tight text-white">{t('scanUi.cancelledBig')}</DialogTitle>
              <DialogDescription className="mt-2 text-[20px] font-semibold text-white">{t('scanUi.doNotShip')}</DialogDescription>
              <p className="mt-3 text-[14px] text-red-100">
                {cancelBlockShown.externalNumber || cancelBlockShown.customerName || cancelBlockShown.raw}
              </p>
              <button
                type="button"
                onClick={() => setCancelBlock(null)}
                className="mt-8 inline-flex h-11 items-center rounded-xl bg-white px-6 text-[14px] font-semibold text-red-900"
              >
                {t('scanUi.understood')}
              </button>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={confirmClose} onOpenChange={setConfirmClose}>
        <DialogContent
          overlayClassName="z-[95]"
          className="z-[95] max-w-sm bg-surface-2 p-5"
        >
            <DialogTitle className="text-[15px] font-semibold tracking-normal">{t('scanUi.leaveTitle')}</DialogTitle>
            <DialogDescription className="mt-2 text-[13px] text-neutral-600 dark:text-neutral-300">
              {t('scanUi.leaveBody', { count: counts.ok })}
            </DialogDescription>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setConfirmClose(false)}>
                {t('scanUi.stay')}
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setConfirmClose(false)
                  onOpenChange(false)
                }}
              >
                {t('scanUi.leave')}
              </Button>
            </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(capacityFull && currentLot && capacityFull.lot.capacity != null)}
        onOpenChange={(next) => !next && setCapacityFull(null)}
      >
        <DialogContent
          overlayClassName="z-[95]"
          className="z-[95] max-w-sm bg-surface-2 p-5"
        >
          {capacityFullShown ? (
            <>
            <DialogTitle className="text-[15px] font-semibold tracking-normal">
              {t('lots.capacityFullTitle', {
                count: capacityFullShown.lot.orderCount,
                capacity: capacityFullShown.lot.capacity ?? 0,
              })}
            </DialogTitle>
            <DialogDescription className="mt-2 text-[13px] text-neutral-600 dark:text-neutral-300">
              {capacityFullShown.lot.ref} · {t('lots.capacityFullAction')}
            </DialogDescription>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setCapacityFull(null)}>
                {t('lots.cancel')}
              </Button>
              <Button
                type="button"
                disabled={busy || !token}
                onClick={() => {
                  if (!token || !capacityFull) return
                  const pending = capacityFull.pendingOrderId
                  const full = capacityFull.lot
                  setBusy(true)
                  setCapacityFull(null)
                  void (async () => {
                    try {
                      const { lot, autoPrint } = await closeShipmentLot(token, full.id, {
                        boxCount: Math.max(1, full.boxCount || 1),
                      })
                      if (autoPrint) {
                        const data = await fetchLotPrintData(token, lot.id)
                        printLotLabelHtml(buildLotLabelHtml(data))
                      }
                      const next = await createShipmentLot(token, {
                        carrierAccountId: full.carrierAccountId,
                        warehouseId: full.warehouseId,
                        capacity: full.capacity,
                        governorate: full.governorate,
                      })
                      setCurrentLot(next)
                      setLotNotice(t('scanUi.lotRotated', { ref: lot.ref, next: next.ref }))
                      try {
                        const closedFull = await getShipmentLot(token, lot.id)
                        const orderIds = (closedFull.orders ?? []).map((o) => o.id)
                        if (orderIds.length) offerBordereaux(lot.ref, orderIds)
                      } catch {
                        /* ignore */
                      }
                      if (pending) {
                        const attached = await ensureLotForOrder(token, {
                          orderId: pending,
                          preferredLotId: next.id,
                        })
                        setCurrentLot(attached)
                      }
                    } catch (e) {
                      setLotNotice(
                        e instanceof Error ? e.message : t('scanUi.lotRotateFailed'),
                      )
                    } finally {
                      setBusy(false)
                    }
                  })()
                }}
              >
                {t('lots.capacityFullAction')}
              </Button>
            </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={newLotPrompt} onOpenChange={setNewLotPrompt}>
        <DialogContent
          overlayClassName="z-[95]"
          className="z-[95] max-w-sm bg-surface-2 p-5"
        >
            <DialogTitle className="text-[15px] font-semibold tracking-normal">{t('lots.newLotTitle')}</DialogTitle>
            <DialogDescription className="mt-1 text-[13px] text-neutral-500">{t('lots.newLotDesc')}</DialogDescription>
            <label className="mt-3 block text-[12px] font-medium text-neutral-600 dark:text-neutral-300">
              {t('lots.lotCapacityOverride')}
              <input
                type="number"
                min={1}
                max={500}
                placeholder={
                  lotsCapacityLimited
                    ? String(lotsDefaultCapacity)
                    : t('lots.lotCapacityUnlimited')
                }
                value={newLotCapacity}
                onChange={(e) => setNewLotCapacity(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-white/10 dark:bg-neutral-950"
              />
            </label>
            <p className="mt-1 text-[11px] text-neutral-500">{t('lots.lotCapacityOverrideHelp')}</p>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setNewLotPrompt(false)}>
                {t('lots.cancel')}
              </Button>
              <Button
                type="button"
                disabled={busy || !token}
                onClick={() => {
                  if (!token) return
                  const trimmed = newLotCapacity.trim()
                  let capacity: number | null | undefined
                  if (trimmed === '') {
                    capacity = lotsCapacityLimited ? undefined : null
                  } else {
                    capacity = Math.max(1, Math.min(500, Number(trimmed) || 1))
                  }
                  setNewLotPrompt(false)
                  setBusy(true)
                  void createShipmentLot(token, {
                    carrierAccountId: currentLot?.carrierAccountId,
                    warehouseId: currentLot?.warehouseId,
                    capacity,
                  })
                    .then((lot) => {
                      setCurrentLot(lot)
                      setLotNotice(null)
                    })
                    .catch((e) =>
                      setLotNotice(e instanceof Error ? e.message : t('scanUi.lotCreateFailed')),
                    )
                    .finally(() => setBusy(false))
                }}
              >
                {t('lots.newLotTitle')}
              </Button>
            </div>
        </DialogContent>
      </Dialog>

      <Dialog open={closeLotPrompt && currentLot != null} onOpenChange={setCloseLotPrompt}>
        <DialogContent
          overlayClassName="z-[95]"
          className="z-[95] max-w-sm bg-surface-2 p-5"
        >
          {closeLotShown ? (
            <>
            <DialogTitle className="text-[15px] font-semibold tracking-normal">{t('lots.closeDialogTitle')}</DialogTitle>
            <DialogDescription className="mt-1 text-[13px] text-neutral-500">
              {closeLotShown.ref} ·{' '}
              {closeLotShown.capacity == null || closeLotShown.capacity <= 0
                ? t('lots.parcelsCount', { count: closeLotShown.orderCount })
                : `${closeLotShown.orderCount}/${closeLotShown.capacity}`}
            </DialogDescription>
            <label className="mt-3 block text-[12px] font-medium text-neutral-600 dark:text-neutral-300">
              {t('lots.boxCountLabel')}
              <input
                type="number"
                min={1}
                max={50}
                value={closeLotBoxCount}
                onChange={(e) =>
                  setCloseLotBoxCount(Math.max(1, Number(e.target.value) || 1))
                }
                className="mt-1 h-9 w-full rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-white/10 dark:bg-neutral-950"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setCloseLotPrompt(false)}>
                {t('lots.cancel')}
              </Button>
              <Button
                type="button"
                disabled={busy || !token}
                onClick={() => {
                  if (!token || !currentLot) return
                  const lotId = currentLot.id
                  setCloseLotPrompt(false)
                  setBusy(true)
                  void closeShipmentLot(token, lotId, {
                    boxCount: Math.max(1, closeLotBoxCount),
                  })
                    .then(async ({ lot, autoPrint }) => {
                      setCurrentLot(null)
                      setLotNotice(t('scanUi.lotClosed', { ref: lot.ref }))
                      if (autoPrint) {
                        const data = await fetchLotPrintData(token, lot.id)
                        printLotLabelHtml(buildLotLabelHtml(data))
                      }
                      try {
                        const full = await getShipmentLot(token, lot.id)
                        const orderIds = (full.orders ?? []).map((o) => o.id)
                        if (orderIds.length) offerBordereaux(lot.ref, orderIds)
                      } catch {
                        /* ignore */
                      }
                    })
                    .catch((e) =>
                      setLotNotice(e instanceof Error ? e.message : t('scanUi.lotCloseFailed')),
                    )
                    .finally(() => setBusy(false))
                }}
              >
                {t('lots.closeAndPrint')}
              </Button>
            </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
      </DialogContent>
    </Dialog>
  )
}
