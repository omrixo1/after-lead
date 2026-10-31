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
  fetchInventorySettings,
  markWmsPackMissing,
  scanWmsPack,
  startWmsPack,
  type WmsPackVerification,
} from '@/lib/inventory-api'
import { scanBeep } from '@/lib/scan-sounds'
import { printLabelsPayload } from '@/print/run-print'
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
import { ActionFooter } from '@/components/ui/action-footer'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useFreshIds } from '@afterlead/ui'
import { useI18n } from '@/lib/i18n'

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

function verificationLabel(v: ScanVerification, message: string) {
  switch (v) {
    case 'ok':
      return { text: '✓ OK', tone: 'ok' as const }
    case 'lot':
      return { text: message || 'Lot', tone: 'ok' as const }
    case 'already_ready':
      return { text: message || 'Déjà prête à expédier', tone: 'warn' as const }
    case 'revoked':
      return { text: message || 'Envoi annulé', tone: 'err' as const }
    case 'cancelled':
      return { text: message || 'Annulée — ne pas expédier', tone: 'err' as const }
    case 'wrong_status':
      return { text: message, tone: 'err' as const }
    default:
      return { text: message || 'Code inconnu', tone: 'err' as const }
  }
}

function money(total?: number, currency?: string) {
  if (total == null) return '—'
  return `${total.toFixed(3)} ${currency || 'TND'}`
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
  const { t } = useI18n()
  const showLotsAdminHint = canManageApps(user)
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState(false)
  const [statusMsg, setStatusMsg] = useState('Scannez les colis…')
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
  const [printBordereauxToast, setPrintBordereauxToast] = useState<{
    lotId: string
    ref: string
    orderIds: string[]
  } | null>(null)
  const seededLotRef = useRef<string | null>(null)
  const [packVerifyEnabled, setPackVerifyEnabled] = useState(false)
  const [activePack, setActivePack] = useState<WmsPackVerification | null>(null)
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
          setPackVerifyEnabled(Boolean(s.wmsEnabled && s.wmsPackVerify))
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
    void addLotToManifest(token, manifestId, seedLotId)
      .then((added) => {
        if (cancelled) return
        scanBeep(added.failed.length ? 'warn' : 'ok')
        const note = [
          `Lot ${added.ref} · ${added.ok.length}/${added.total} ajouté(s)`,
          added.failed.length ? `${added.failed.length} échec(s)` : null,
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
          customerName: `${added.ok.length} colis`,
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
        setStatusMsg('Doublon — déjà scanné')
        onRowsChange((prev) =>
          prev.map((r) =>
            r.orderId === res.orderId && r.verification === 'ok'
              ? { ...r, flash: true, message: 'Doublon — déjà scanné' }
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
                    : 'Lot indisponible'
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
    [onRowsChange, rows, lotsEnabled, mode, token, currentLot?.id],
  )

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
            setStatusMsg(scanRes.message)
            if (scanRes.pack.allDone) {
              try {
                const done = await completeWmsPack(token, activePackOrder.orderId)
                setActivePack(done)
                if (done.status === 'PASSED') {
                  addOrFlash(activePackOrder)
                  setActivePack(null)
                  setActivePackOrder(null)
                  setStatusMsg('Colisage OK — ajouté au lot')
                  scanBeep('ok')
                }
              } catch (e) {
                setStatusMsg(e instanceof Error ? e.message : 'Clôture colisage refusée')
                scanBeep('warn')
                setFlashZone('warn')
              }
            }
          } else {
            scanBeep('err')
            setFlashZone('err')
            setPackWrong(scanRes.code === 'WRONG_ITEM')
            setStatusMsg(scanRes.message)
          }
          return
        }

        // Mode vérification contenu d’un lot : on accumulate les scans commande.
        if (mode === 'manifest' && verifyLotId && !parsed.lotToken) {
          const res = await verifyScan(token, { raw, context: mode })
          if (res.verification === 'ok' && res.orderId) {
            setVerifyScanned((prev) =>
              prev.includes(res.orderId!) ? prev : [...prev, res.orderId!],
            )
            scanBeep('ok')
            setFlashZone('ok')
            setStatusMsg(`Contrôle lot · ${res.externalNumber || res.orderId}`)
          } else {
            addOrFlash(res)
          }
          return
        }

        const res = await verifyScan(token, { raw, context: mode })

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
              `Colisage · ${res.externalNumber || res.orderId.slice(-6)} — scannez les articles`,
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
              `Lot ${added.ref} · ${added.ok.length}/${added.total} ajouté(s)`,
              added.failed.length ? `${added.failed.length} échec(s)` : null,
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
              customerName: `${added.ok.length} colis`,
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
        await printLabelsPayload(res.printLabels)
      } else if (res.pdfBase64) {
        const bin = Uint8Array.from(atob(res.pdfBase64), (c) => c.charCodeAt(0))
        downloadPdfBlob(new Blob([bin], { type: 'application/pdf' }), 'bordereaux.pdf')
      }
      const note = [
        `${res.ok.length} OK`,
        res.failed.length ? `${res.failed.length} échec(s)` : null,
        ignored > 0 ? `${ignored} ligne(s) ignorée(s)` : null,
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
            setLotNotice(e instanceof Error ? e.message : 'Attache lot échouée')
          }
        }
        const done = new Set(res.ok.map((o) => o.orderId))
        onRowsChange((prev) => prev.filter((r) => !r.orderId || !done.has(r.orderId)))
        onApplied?.({ action, okCount: res.ok.length })
      }
      return res
    } catch (e) {
      setActionNotice(e instanceof Error ? e.message : 'Erreur')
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
        setActionNotice('Vérifiez le contenu de chaque lot avant validation')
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
            downloadPdfBlob(blob, 'manifeste.pdf')
          } catch {
            /* PDF optionnel — validation déjà OK */
          }
        }
        onValidatedPickup?.({ manifestId, ok: true })
        onRowsChange([])
        setManifestLots([])
      } else {
        const fails = res.results.filter((r) => !r.ok)
        setActionNotice(`Validation partielle : ${fails.length} échec(s)`)
        scanBeep('warn')
        onValidatedPickup?.({ manifestId, ok: false })
      }
    } catch (e) {
      setActionNotice(e instanceof Error ? e.message : 'Validation impossible')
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
        `${added.ok.length} vers manifeste${added.failed.length ? ` · ${added.failed.length} échec(s)` : ''}${ignored > 0 ? ` · ${ignored} ignorée(s)` : ''}`,
      )
      onApplied?.({ action: 'add_to_manifest', okCount: added.ok.length })
    } catch (e) {
      setActionNotice(e instanceof Error ? e.message : 'Erreur')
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
        ? `${res.ref} complet`
        : `${res.ref} · ${res.detached.length} manquant(s) détaché(s)${res.alert ? ` — ${res.alert}` : ''}`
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
      label: 'Exporter la liste',
      disabled: rows.length === 0,
      onSelect: exportCsv,
    }
    const clearMore = {
      id: 'clear',
      label: 'Vider la liste',
      disabled: rows.length === 0,
      destructive: true,
      needsConfirm: true,
      confirmTitle: 'Vider la liste',
      confirmDescription: 'Supprimer toutes les lignes scannées ?',
      onSelect: () => onRowsChange([]),
    }

    if (mode === 'pack') {
      return {
        primary: {
          id: 'mark_ready',
          label: `Envoyer en Prêt à expédier (${okIds.length})`,
          disabled: busy || okIds.length === 0,
          onSelect: () => void runAction('mark_ready'),
        },
        secondary: {
          id: 'reprint',
          label: `Réimprimer les bordereaux (${okIds.length})`,
          disabled: busy || okIds.length === 0,
          onSelect: () => void runAction('reprint'),
        },
        more: [
          {
            id: 'manifest',
            label: 'Ajouter à un manifeste',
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
                label: `Terminer contrôle (${verifyScanned.length})`,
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
          label: `Ajouter au manifeste (${okIds.length})`,
          disabled: busy || okIds.length === 0 || !manifestId,
          onSelect: () => void runAction('add_to_manifest'),
        },
        more,
      }
    }

    return {
      primary: {
        id: 'return_in',
        label: `Réceptionner — remis en stock (${okIds.length})`,
        disabled: busy || okIds.length === 0,
        onSelect: () => void runAction('receive_return', { returnMode: 'RETURN_IN' }),
      },
      secondary: null,
      more: [
        {
          id: 'return_damaged',
          label: `Réceptionner — endommagé (${okIds.length})`,
          disabled: busy || okIds.length === 0,
          destructive: true,
          needsConfirm: true,
          confirmTitle: 'Réception endommagée',
          confirmDescription: 'Marquer ces colis comme endommagés ?',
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

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-black/50 p-0 sm:p-3 sm:items-center sm:justify-center">
      <div className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl dark:bg-neutral-950 sm:h-[90vh] sm:max-w-[90vw] sm:rounded-2xl sm:border sm:border-neutral-200 dark:sm:border-white/10">
        <ScanModalErrorBoundary rows={rows} onRetry={() => setCamera(false)}>
        {/* Header */}
        <div className="flex shrink-0 items-center gap-2 border-b border-neutral-200 px-4 py-3 dark:border-white/10">
          <ScanLine className="size-5" />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold">
              {mode === 'pack'
                ? 'Scanner — En préparation'
                : mode === 'manifest'
                  ? t('orders.scanPickupTitle')
                  : 'Scanner — Retours'}
            </p>
            <p className="text-[12px] tabular-nums text-neutral-500">
              {counts.scanned} scannée{counts.scanned > 1 ? 's' : ''}
              {counts.other ? ` · ${counts.other} déjà prête(s)` : ''}
              {counts.errors ? ` · ${counts.errors} erreur${counts.errors > 1 ? 's' : ''}` : ''}
              {' · '}
              {counts.ok} OK
            </p>
            {mode === 'pack' && lotsEnabled ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px]">
                <span className="rounded-md bg-neutral-100 px-2 py-0.5 font-medium dark:bg-white/10">
                  {currentLot
                    ? `Lot en cours : ${currentLot.ref} (${currentLot.carrierName || 'Sans transporteur'} · ${currentLot.warehouseName || '—'}) — ${
                        currentLot.capacity == null || currentLot.capacity <= 0
                          ? t('lots.parcelsCount', { count: currentLot.orderCount })
                          : `${currentLot.orderCount}/${currentLot.capacity} colis`
                      }`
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
                  Nouveau lot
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
                  Fermer le lot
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
            {camera ? 'Fermer' : 'Caméra'}
          </Button>
          <Button
            type="button"
            size="icon"
            variant="secondary"
            onClick={requestClose}
            aria-label="Fermer"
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
          <p className="mt-1 text-[12px] text-neutral-500">
            Douchette active — pas besoin de cliquer dans un champ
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
          <div className="shrink-0 border-b border-neutral-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#141414]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold">
                Checklist colisage ·{' '}
                {activePackOrder.externalNumber || activePackOrder.orderId?.slice(-6)}
              </p>
              <button
                type="button"
                className="text-[12px] text-neutral-500 underline"
                onClick={() => {
                  setActivePack(null)
                  setActivePackOrder(null)
                  setPackWrong(false)
                  setStatusMsg('Scannez les colis…')
                }}
              >
                Annuler
              </button>
            </div>
            <ul className="max-h-40 space-y-1.5 overflow-auto">
              {activePack.lines.map((l) => {
                const done = l.qtyScanned >= l.qtyExpected || Boolean(l.missingReason)
                return (
                  <li
                    key={l.id}
                    className={cn(
                      'flex flex-wrap items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[12px]',
                      done ? 'bg-emerald-50 dark:bg-emerald-950/30' : 'bg-neutral-50 dark:bg-white/5',
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {l.variant?.title ?? l.variantId}
                    </span>
                    <span className="font-mono tabular-nums">
                      {l.qtyScanned}/{l.qtyExpected}
                    </span>
                    {!done && token ? (
                      <span className="flex gap-1">
                        {(
                          [
                            ['RUPTURE', 'Rupture'],
                            ['DAMAGED', 'Endommagé'],
                            ['NOT_FOUND', 'Introuvable'],
                          ] as const
                        ).map(([code, label]) => (
                          <button
                            key={code}
                            type="button"
                            className="rounded border border-neutral-200 px-1.5 py-0.5 text-[10px] dark:border-white/10"
                            disabled={busy}
                            onClick={() => {
                              if (!activePackOrder.orderId) return
                              void markWmsPackMissing(
                                token,
                                activePackOrder.orderId,
                                l.id,
                                code,
                              )
                                .then(async (pack) => {
                                  setActivePack(pack)
                                  if (pack.allDone) {
                                    const donePack = await completeWmsPack(
                                      token,
                                      activePackOrder.orderId!,
                                    )
                                    setActivePack(donePack)
                                    if (donePack.status === 'PASSED') {
                                      addOrFlash(activePackOrder)
                                      setActivePack(null)
                                      setActivePackOrder(null)
                                      setStatusMsg('Colisage OK — ajouté au lot')
                                      scanBeep('ok')
                                    }
                                  }
                                })
                                .catch((e) => {
                                  setStatusMsg(
                                    e instanceof Error ? e.message : 'Motif manquant refusé',
                                  )
                                  scanBeep('err')
                                })
                            }}
                          >
                            {label}
                          </button>
                        ))}
                      </span>
                    ) : l.missingReason ? (
                      <span className="text-amber-700 dark:text-amber-300">{l.missingReason}</span>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </div>
        ) : null}

        {/* Table */}
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[900px] text-left text-[12.5px]">
            <thead className="sticky top-0 z-[1] border-b border-neutral-200 bg-[#fafafa] text-[11px] uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-[#1a1a1a]">
              <tr>
                <th className="px-2 py-2 font-medium">#</th>
                <th className="px-2 py-2 font-medium">Réf</th>
                <th className="px-2 py-2 font-medium">Client</th>
                <th className="px-2 py-2 font-medium">Téléphone</th>
                <th className="px-2 py-2 font-medium">Gouvernorat</th>
                <th className="px-2 py-2 font-medium">Produits</th>
                <th className="px-2 py-2 text-end font-medium">Total</th>
                <th className="px-2 py-2 font-medium">Statut actuel</th>
                <th className="px-2 py-2 font-medium">Vérification</th>
                <th className="w-10 px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-3 py-10 text-center text-neutral-400">
                    Aucun scan — commencez à scanner
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => {
                  const v = verificationLabel(r.verification, r.message)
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
                          r.verification === 'wrong_status') &&
                          'bg-red-50/50 dark:bg-red-950/20',
                      )}
                    >
                      <td className="px-2 py-2 tabular-nums text-neutral-400">{rows.length - i}</td>
                      <td className="px-2 py-2 font-mono font-medium">{scanRowRefLabel(r)}</td>
                      <td className="max-w-[140px] truncate px-2 py-2">{r.customerName || '—'}</td>
                      <td className="px-2 py-2 tabular-nums">{r.phone || '—'}</td>
                      <td className="px-2 py-2">{r.governorate || '—'}</td>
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
                              Réessayer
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
                              Voir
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
                              Identifier
                            </button>
                          ) : null}
                          <button
                            type="button"
                            aria-label="Retirer"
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
                {ignored} ligne{ignored > 1 ? 's' : ''} ignorée{ignored > 1 ? 's' : ''} (hors OK)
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
                    Vérification contenu obligatoire
                    {manifestLots.some((l) => !l.verified) ? ' — en attente' : ' — OK'}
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
                          setStatusMsg(`Contrôle ${lot.ref} — scannez chaque colis`)
                        }}
                        className={cn(
                          'inline-flex h-9 items-center rounded-lg border px-3 text-[13px] font-medium disabled:opacity-40',
                          lot.verified
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-100'
                            : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100',
                        )}
                      >
                        {lot.verified ? '✓ ' : ''}Vérifier le contenu · {lot.ref}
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
      </div>

      {cancelBlock ? (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-red-950/90 p-6">
          <div className="max-w-lg text-center text-white">
            <p className="text-[42px] font-black tracking-tight">ANNULÉE</p>
            <p className="mt-2 text-[20px] font-semibold">Ne pas expédier</p>
            <p className="mt-3 text-[14px] text-red-100">
              {cancelBlock.externalNumber || cancelBlock.customerName || cancelBlock.raw}
            </p>
            <button
              type="button"
              onClick={() => setCancelBlock(null)}
              className="mt-8 inline-flex h-11 items-center rounded-xl bg-white px-6 text-[14px] font-semibold text-red-900"
            >
              Compris
            </button>
          </div>
        </div>
      ) : null}

      {confirmClose ? (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900">
            <p className="text-[15px] font-semibold">Quitter le scan ?</p>
            <p className="mt-2 text-[13px] text-neutral-600 dark:text-neutral-300">
              Vous avez {counts.ok} colis scanné{counts.ok > 1 ? 's' : ''} non traité
              {counts.ok > 1 ? 's' : ''}. La liste sera conservée si vous rouvrez le scan.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setConfirmClose(false)}>
                Rester
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setConfirmClose(false)
                  onOpenChange(false)
                }}
              >
                Quitter
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {capacityFull && currentLot && capacityFull.lot.capacity != null ? (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900">
            <p className="text-[15px] font-semibold">
              {t('lots.capacityFullTitle', {
                count: capacityFull.lot.orderCount,
                capacity: capacityFull.lot.capacity,
              })}
            </p>
            <p className="mt-2 text-[13px] text-neutral-600 dark:text-neutral-300">
              {capacityFull.lot.ref} · {t('lots.capacityFullAction')}
            </p>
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
                      setLotNotice(`Lot ${lot.ref} fermé → ${next.ref}`)
                      try {
                        const closedFull = await getShipmentLot(token, lot.id)
                        const orderIds = (closedFull.orders ?? []).map((o) => o.id)
                        if (orderIds.length) {
                          setPrintBordereauxToast({
                            lotId: lot.id,
                            ref: lot.ref,
                            orderIds,
                          })
                        }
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
                        e instanceof Error ? e.message : 'Rotation de lot impossible',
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
          </div>
        </div>
      ) : null}

      {newLotPrompt ? (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900">
            <p className="text-[15px] font-semibold">{t('lots.newLotTitle')}</p>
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
                      setLotNotice(e instanceof Error ? e.message : 'Création lot impossible'),
                    )
                    .finally(() => setBusy(false))
                }}
              >
                {t('lots.newLotTitle')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {printBordereauxToast ? (
        <div className="fixed inset-x-0 bottom-6 z-[96] flex justify-center px-4">
          <div className="flex max-w-lg flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-3 shadow-xl dark:border-white/10 dark:bg-neutral-900">
            <p className="text-[13px] font-medium">
              {t('lots.printBordereauxToast', { ref: printBordereauxToast.ref })}
            </p>
            <Button
              type="button"
              size="sm"
              disabled={busy || !token}
              onClick={() => {
                if (!token || !printBordereauxToast) return
                const ids = printBordereauxToast.orderIds
                setPrintBordereauxToast(null)
                setBusy(true)
                void printLabelsFromClick(token, ids)
                  .then(() => setLotNotice(t('lots.bordereauxPrinted')))
                  .catch((e) =>
                    setLotNotice(e instanceof Error ? e.message : 'Impression impossible'),
                  )
                  .finally(() => setBusy(false))
              }}
            >
              {t('lots.reprintAllLabels')}
            </Button>
            <button
              type="button"
              className="h-8 rounded-lg px-2 text-[12px] text-neutral-500 hover:underline"
              onClick={() => setPrintBordereauxToast(null)}
            >
              {t('lots.later')}
            </button>
          </div>
        </div>
      ) : null}

      {closeLotPrompt && currentLot ? (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900">
            <p className="text-[15px] font-semibold">{t('lots.closeDialogTitle')}</p>
            <p className="mt-1 text-[13px] text-neutral-500">
              {currentLot.ref} ·{' '}
              {currentLot.capacity == null || currentLot.capacity <= 0
                ? t('lots.parcelsCount', { count: currentLot.orderCount })
                : `${currentLot.orderCount}/${currentLot.capacity}`}
            </p>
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
                      setLotNotice(`Lot ${lot.ref} fermé`)
                      if (autoPrint) {
                        const data = await fetchLotPrintData(token, lot.id)
                        printLotLabelHtml(buildLotLabelHtml(data))
                      }
                      try {
                        const full = await getShipmentLot(token, lot.id)
                        const orderIds = (full.orders ?? []).map((o) => o.id)
                        if (orderIds.length) {
                          setPrintBordereauxToast({
                            lotId: lot.id,
                            ref: lot.ref,
                            orderIds,
                          })
                        }
                      } catch {
                        /* ignore */
                      }
                    })
                    .catch((e) =>
                      setLotNotice(e instanceof Error ? e.message : 'Fermeture impossible'),
                    )
                    .finally(() => setBusy(false))
                }}
              >
                {t('lots.closeAndPrint')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
