import { Loader2, Lock, PhoneCall, Plus, Trash2, X } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { useQueryClient } from '@tanstack/react-query'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  academyPrimarySolidButtonClass,
  academySuccessText,
} from '@/lib/academy-ui'
import {
  type CodAppSettings,
  type CodDisqualReasonItem,
  type CodMarkMenuItem,
  type CodPurchaseReasonOption,
  patchCodAppSettings,
} from '@/lib/app-settings-api'
import { ApiError } from '@/lib/api'
import {
  deriveManualOrderSourcesForUi,
  isCodBuiltInManualOrderSourceId,
  serializeManualOrderSourcesForCompare,
  type ManualOrderSourceOption,
} from '@/lib/cod-manual-order-sources-ui'
import { deriveCodPurchaseReasonsForUi, isCodBuiltInPurchaseReasonId } from '@/lib/cod-purchase-reasons-ui'
import {
  COD_SETTINGS_ROW_DATA_ATTR,
  type CodSettingsMenuScrollSection,
  deriveCodDisqualReasonItemsForUi,
  deriveCodMarkMenuItemsForUi,
  isCodBuiltInDisqualReasonId,
  isCodBuiltInMarkMenuId,
  isValidCodSettingsSlug,
  mergeCodAppSettingsForUi,
  newCodDisqualMenuStoredSlug,
  newCodMarkMenuStoredValue,
  newCodSettingsRowId,
  serializeDisqualMenuForCompare,
  serializeMarkMenuForCompare,
  serializePurchaseReasonsForCompare,
} from '@/pages/cod-confirmations/lib/cod-settings-ui'
import { cn } from '@/lib/utils'

export type CodSettingsDialogProps = {
  open: boolean
  codSettings: CodAppSettings | null
  codSettingsLoading: boolean
  codSettingsError: string | null
  onRetryLoad: () => void
  onSettingsUpdated: (next: CodAppSettings) => void
}

export function CodSettingsDialog({
  open,
  codSettings,
  codSettingsLoading,
  codSettingsError,
  onRetryLoad,
  onSettingsUpdated,
}: CodSettingsDialogProps) {
  const { token, user } = useAuth()
  const queryClient = useQueryClient()
  const codMaxAttemptsInputId = useId()
  const codManualOrderSettingsFormId = useId()

  const [codDraft, setCodDraft] = useState('')
  const [purchaseReasonsLocal, setPurchaseReasonsLocal] = useState<CodPurchaseReasonOption[]>([])
  const [manualSourcesLocal, setManualSourcesLocal] = useState<ManualOrderSourceOption[]>([])
  const [markMenuLocal, setMarkMenuLocal] = useState<CodMarkMenuItem[]>([])
  const [disqualMenuLocal, setDisqualMenuLocal] = useState<CodDisqualReasonItem[]>([])
  const purchaseReasonsHydratedRef = useRef(false)
  const manualOrderSettingsHydratedRef = useRef(false)
  const markMenuHydratedRef = useRef(false)
  const disqualMenuHydratedRef = useRef(false)
  const markMenuScrollRef = useRef<HTMLDivElement>(null)
  const disqualMenuScrollRef = useRef<HTMLDivElement>(null)
  const purchaseReasonsScrollRef = useRef<HTMLDivElement>(null)
  const codSettingsRowFocusRef = useRef<{ section: CodSettingsMenuScrollSection; id: string } | null>(
    null,
  )
  const [codSettingsSaving, setCodSettingsSaving] = useState(false)
  const [codSettingsFeedback, setCodSettingsFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  )

  const purchaseReasonsDirty = useMemo(() => {
    if (!codSettings) return false
    return (
      serializePurchaseReasonsForCompare(purchaseReasonsLocal) !==
      serializePurchaseReasonsForCompare(deriveCodPurchaseReasonsForUi(codSettings))
    )
  }, [purchaseReasonsLocal, codSettings])

  const markMenuDirty = useMemo(() => {
    if (!codSettings) return false
    return (
      serializeMarkMenuForCompare(markMenuLocal) !==
      serializeMarkMenuForCompare(deriveCodMarkMenuItemsForUi(codSettings))
    )
  }, [markMenuLocal, codSettings])

  const disqualMenuDirty = useMemo(() => {
    if (!codSettings) return false
    return (
      serializeDisqualMenuForCompare(disqualMenuLocal) !==
      serializeDisqualMenuForCompare(deriveCodDisqualReasonItemsForUi(codSettings))
    )
  }, [disqualMenuLocal, codSettings])

  const manualOrderSettingsDirty = useMemo(() => {
    if (!codSettings) return false
    return (
      serializeManualOrderSourcesForCompare(manualSourcesLocal) !==
      serializeManualOrderSourcesForCompare(deriveManualOrderSourcesForUi(codSettings))
    )
  }, [manualSourcesLocal, codSettings])

  useEffect(() => {
    if (!open) {
      purchaseReasonsHydratedRef.current = false
      manualOrderSettingsHydratedRef.current = false
      markMenuHydratedRef.current = false
      disqualMenuHydratedRef.current = false
      setCodSettingsFeedback(null)
      return
    }
    if (!codSettings) return
    setCodDraft(String(codSettings.codMaxCallAttempts))
    if (!purchaseReasonsHydratedRef.current) {
      setPurchaseReasonsLocal(deriveCodPurchaseReasonsForUi(codSettings).map((r) => ({ ...r })))
      purchaseReasonsHydratedRef.current = true
    }
    if (!manualOrderSettingsHydratedRef.current) {
      setManualSourcesLocal(deriveManualOrderSourcesForUi(codSettings).map((r) => ({ ...r })))
      manualOrderSettingsHydratedRef.current = true
    }
    if (!markMenuHydratedRef.current) {
      setMarkMenuLocal(deriveCodMarkMenuItemsForUi(codSettings).map((r) => ({ ...r })))
      markMenuHydratedRef.current = true
    }
    if (!disqualMenuHydratedRef.current) {
      setDisqualMenuLocal(deriveCodDisqualReasonItemsForUi(codSettings).map((r) => ({ ...r })))
      disqualMenuHydratedRef.current = true
    }
  }, [open, codSettings])

  useLayoutEffect(() => {
    const pending = codSettingsRowFocusRef.current
    if (!pending) return
    const scrollEl =
      pending.section === 'mark'
        ? markMenuScrollRef.current
        : pending.section === 'disqual'
          ? disqualMenuScrollRef.current
          : purchaseReasonsScrollRef.current
    const attr = COD_SETTINGS_ROW_DATA_ATTR[pending.section]
    const row = scrollEl?.querySelector<HTMLElement>(`[${attr}="${CSS.escape(pending.id)}"]`)
    codSettingsRowFocusRef.current = null
    if (!row) return
    row.scrollIntoView({ block: 'end', behavior: 'smooth' })
    const input = row.querySelector<HTMLInputElement>('input:not([disabled])')
    input?.focus({ preventScroll: true })
  }, [markMenuLocal, disqualMenuLocal, purchaseReasonsLocal])

  async function saveCodMaxCallAttempts() {
    setCodSettingsFeedback(null)
    if (!token || !user?.isSuperAdmin) return
    const n = Number.parseInt(codDraft.trim(), 10)
    if (Number.isNaN(n) || n < 0 || n > 999) {
      setCodSettingsFeedback({ type: 'err', text: 'Entrez un nombre entre 0 et 999 (0 = illimité).' })
      return
    }
    setCodSettingsSaving(true)
    try {
      const next = await patchCodAppSettings(token, { codMaxCallAttempts: n })
      const merged = mergeCodAppSettingsForUi(next)
      onSettingsUpdated(merged)
      setCodDraft(String(next.codMaxCallAttempts))
      setCodSettingsFeedback({ type: 'ok', text: 'Enregistré.' })
    } catch (err) {
      setCodSettingsFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Enregistrement impossible.',
      })
    } finally {
      setCodSettingsSaving(false)
    }
  }

  async function saveCodMarkMenu() {
    setCodSettingsFeedback(null)
    if (!token || !user?.isSuperAdmin || !codSettings) return
    const cleaned = markMenuLocal
      .map((r) => ({
        id: r.id.trim().slice(0, 64),
        value: r.value.trim(),
        label: r.label.trim().slice(0, 200),
      }))
      .filter((r) => r.id.length > 0 && r.value.length > 0 && r.label.length > 0)
    for (const r of cleaned) {
      if (!isValidCodSettingsSlug(r.value)) {
        setCodSettingsFeedback({
          type: 'err',
          text: `Code « ${r.value} » invalide : commencez par une lettre minuscule, puis lettres, chiffres ou _ (max 64 car.).`,
        })
        return
      }
    }
    if (cleaned.length === 0) {
      setCodSettingsFeedback({
        type: 'err',
        text: 'Au moins une ligne valide (code + libellé) est requise pour le menu « Marquer ».',
      })
      return
    }
    setCodSettingsSaving(true)
    try {
      const next = await patchCodAppSettings(token, { codMarkMenuItems: cleaned })
      const merged = mergeCodAppSettingsForUi(next)
      onSettingsUpdated(merged)
      setMarkMenuLocal(deriveCodMarkMenuItemsForUi(next).map((r) => ({ ...r })))
      setCodSettingsFeedback({ type: 'ok', text: 'Enregistré.' })
    } catch (err) {
      setCodSettingsFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Enregistrement impossible.',
      })
    } finally {
      setCodSettingsSaving(false)
    }
  }

  async function saveCodDisqualReasonMenu() {
    setCodSettingsFeedback(null)
    if (!token || !user?.isSuperAdmin || !codSettings) return
    const cleaned = disqualMenuLocal
      .map((r) => ({
        id: r.id.trim().slice(0, 64),
        slug: r.slug.trim(),
        label: r.label.trim().slice(0, 200),
      }))
      .filter((r) => r.id.length > 0 && r.slug.length > 0 && r.label.length > 0)
    for (const r of cleaned) {
      if (!isValidCodSettingsSlug(r.slug)) {
        setCodSettingsFeedback({
          type: 'err',
          text: `Slug « ${r.slug} » invalide : commencez par une lettre minuscule, puis lettres, chiffres ou _ (max 64 car.).`,
        })
        return
      }
    }
    if (cleaned.length === 0) {
      setCodSettingsFeedback({
        type: 'err',
        text: 'Au moins une ligne valide (code + libellé) est requise pour les motifs d’annulation.',
      })
      return
    }
    setCodSettingsSaving(true)
    try {
      const next = await patchCodAppSettings(token, { codDisqualReasonItems: cleaned })
      const merged = mergeCodAppSettingsForUi(next)
      onSettingsUpdated(merged)
      setDisqualMenuLocal(deriveCodDisqualReasonItemsForUi(next).map((r) => ({ ...r })))
      setCodSettingsFeedback({ type: 'ok', text: 'Enregistré.' })
    } catch (err) {
      setCodSettingsFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Enregistrement impossible.',
      })
    } finally {
      setCodSettingsSaving(false)
    }
  }

  async function saveCodManualOrderSettings() {
    setCodSettingsFeedback(null)
    if (!token || !user?.isSuperAdmin || !codSettings) return
    const cleaned = manualSourcesLocal
      .map((r) => r.label.trim())
      .filter(Boolean)
    if (cleaned.length === 0) {
      setCodSettingsFeedback({ type: 'err', text: 'Ajoutez au moins une source.' })
      return
    }
    setCodSettingsSaving(true)
    try {
      const next = await patchCodAppSettings(token, {
        codManualOrderSources: cleaned,
      })
      const merged = mergeCodAppSettingsForUi(next)
      onSettingsUpdated(merged)
      setManualSourcesLocal(deriveManualOrderSourcesForUi(merged).map((r) => ({ ...r })))
      void queryClient.invalidateQueries({ queryKey: ['app-settings', 'cod'] })
      setCodSettingsFeedback({ type: 'ok', text: 'Enregistré.' })
    } catch (err) {
      setCodSettingsFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Enregistrement impossible.',
      })
    } finally {
      setCodSettingsSaving(false)
    }
  }

  async function saveCodPurchaseReasons() {
    if (!token || !user?.isSuperAdmin || !codSettings) return
    const cleaned = purchaseReasonsLocal
      .map((r) => ({
        id: r.id.trim().slice(0, 64),
        label: r.label.trim().slice(0, 200),
      }))
      .filter((r) => r.id.length > 0 && r.label.length > 0)
    setCodSettingsSaving(true)
    try {
      const next = await patchCodAppSettings(token, { codPurchaseReasons: cleaned })
      const merged = mergeCodAppSettingsForUi(next)
      onSettingsUpdated(merged)
      setPurchaseReasonsLocal(merged.codPurchaseReasons.map((r) => ({ ...r })))
      setCodSettingsFeedback({ type: 'ok', text: 'Enregistré.' })
    } catch (err) {
      setCodSettingsFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Enregistrement impossible.',
      })
    } finally {
      setCodSettingsSaving(false)
    }
  }

  return (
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
            'fixed left-1/2 top-1/2 z-50 grid max-h-[min(90vh,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-lg outline-none sm:p-8',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-150',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-150',
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <PhoneCall className="mt-0.5 size-5 shrink-0 text-[#00897B]" aria-hidden />
              <div className="min-w-0 space-y-1">
                <DialogPrimitive.Title className="text-lg font-semibold leading-tight text-foreground">
                  Paramètres Confirmation
                </DialogPrimitive.Title>
                <p className="text-sm text-muted-foreground">
                  Appels COD, menus, motifs et commandes manuelles.
                </p>
              </div>
            </div>
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="ghost" size="icon-sm" className="shrink-0" aria-label="Fermer">
                <X className="size-4" aria-hidden />
              </Button>
            </DialogPrimitive.Close>
          </div>

          <div className="space-y-4">
            {codSettingsError ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-destructive">{codSettingsError}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-lg"
                  onClick={() => onRetryLoad()}
                >
                  Réessayer
                </Button>
              </div>
            ) : null}
            {codSettingsLoading || !codSettings ? (
              <div className="space-y-3">
                <SkeletonText lines={2} className="w-3/4" />
                <Skeleton className="h-11 max-w-xs rounded-lg" />
              </div>
            ) : (
              <div className="space-y-6">
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">Appels COD</h3>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="min-w-[12rem] py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Réglage
                          </TableHead>
                          <TableHead className="min-w-[8rem] py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Valeur
                          </TableHead>
                          <TableHead className="w-[11rem] py-2 text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Action
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        <TableRow className="hover:bg-muted/40">
                          <TableCell className="align-top text-sm">
                            <span className="font-medium text-foreground">Tentatives «&nbsp;Appelé&nbsp;» max.</span>
                            <p className="mt-1 text-xs text-muted-foreground">
                              <strong>0</strong> = illimité (pas de bascule auto en annulée).
                            </p>
                          </TableCell>
                          <TableCell className="align-top">
                            <Input
                              id={codMaxAttemptsInputId}
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={999}
                              value={codDraft}
                              onChange={(e) => setCodDraft(e.target.value)}
                              className="h-10 w-full max-w-[10rem] rounded-lg font-mono tabular-nums"
                              disabled={codSettingsSaving}
                              aria-label="Tentatives maximum"
                            />
                          </TableCell>
                          <TableCell className="align-top text-end">
                            <Button
                              type="button"
                              size="sm"
                              className={cn(academyPrimarySolidButtonClass, 'px-4')}
                              disabled={codSettingsSaving}
                              onClick={() => void saveCodMaxCallAttempts()}
                            >
                              {codSettingsSaving ? (
                                <>
                                  <Loader2 className="size-4 animate-spin" aria-hidden />
                                  …
                                </>
                              ) : (
                                'Enregistrer'
                              )}
                            </Button>
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </div>

                <div className="space-y-2 border-t border-border pt-5">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-foreground">Menu «&nbsp;Marquer&nbsp;»</h3>
                    <p className="text-xs text-muted-foreground">
                      Libellés affichés aux agents. Les statuts intégrés
                      (cadenas) ont un libellé et une ligne fixes ; ajoutez des entrées personnalisées avec «
                      Ajouter ».
                    </p>
                  </div>
                  <div
                    ref={markMenuScrollRef}
                    className="max-h-[min(360px,50vh)] overflow-auto rounded-xl border border-border/90 bg-muted/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] dark:bg-muted/10 dark:shadow-none"
                  >
                    <Table>
                      <TableHeader>
                        <TableRow className="sticky top-0 z-10 border-b bg-muted/90 backdrop-blur-sm hover:bg-muted/90 dark:bg-muted/80">
                          <TableHead className="min-w-[14rem] py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Libellé
                          </TableHead>
                          <TableHead className="w-[4rem] py-2.5 text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            <span className="sr-only">Actions</span>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {markMenuLocal.length === 0 ? (
                          <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={2} className="py-8 text-center text-sm text-muted-foreground">
                              Aucune ligne — ajoutez puis enregistrez.
                            </TableCell>
                          </TableRow>
                        ) : (
                          markMenuLocal.map((row, i) => {
                            const isBuiltIn = isCodBuiltInMarkMenuId(row.id)
                            return (
                            <TableRow
                              key={row.id}
                              data-cod-mark-row={row.id}
                              className={cn(
                                'border-border/60 hover:bg-background/80 dark:hover:bg-muted/30',
                                isBuiltIn && 'bg-muted/[0.12] dark:bg-muted/15',
                              )}
                            >
                              <TableCell className="py-2.5">
                                <Input
                                  type="text"
                                  value={row.label}
                                  onChange={(e) => {
                                    const next = [...markMenuLocal]
                                    next[i] = { ...next[i], label: e.target.value }
                                    setMarkMenuLocal(next)
                                  }}
                                  disabled={codSettingsSaving || isBuiltIn}
                                  className={cn(
                                    'h-9 min-w-0 border-border/80 text-sm shadow-xs',
                                    isBuiltIn ? 'bg-muted/30 text-foreground' : 'bg-card',
                                  )}
                                  maxLength={200}
                                  placeholder="Libellé dans le menu"
                                  aria-label={
                                    isBuiltIn ? `Libellé intégré : ${row.label}` : `Libellé ligne ${i + 1}`
                                  }
                                />
                              </TableCell>
                              <TableCell className="py-2.5 text-end align-middle">
                                {isBuiltIn ? (
                                  <span
                                    className="inline-flex size-9 items-center justify-center text-muted-foreground"
                                    title="Statut intégré (non modifiable)"
                                  >
                                    <Lock className="size-4 shrink-0" aria-hidden />
                                    <span className="sr-only">Statut intégré, non supprimable</span>
                                  </span>
                                ) : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  className="text-destructive hover:text-destructive"
                                  disabled={codSettingsSaving}
                                  onClick={() => {
                                    setMarkMenuLocal((prev) => prev.filter((_, j) => j !== i))
                                  }}
                                  aria-label="Retirer cette ligne"
                                >
                                  <Trash2 className="size-4" aria-hidden />
                                </Button>
                                )}
                              </TableCell>
                            </TableRow>
                            )
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full gap-1.5 sm:w-auto"
                      disabled={codSettingsSaving}
                      onClick={() => {
                        setCodSettingsFeedback(null)
                        const id = newCodSettingsRowId()
                        const value = newCodMarkMenuStoredValue()
                        codSettingsRowFocusRef.current = { section: 'mark', id }
                        setMarkMenuLocal((prev) => [...prev, { id, value, label: '' }])
                      }}
                    >
                      <Plus className="size-4" aria-hidden />
                      Ajouter
                    </Button>
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full sm:w-auto"
                        disabled={codSettingsSaving || !markMenuDirty}
                        onClick={() => {
                          if (!codSettings) return
                          setMarkMenuLocal(deriveCodMarkMenuItemsForUi(codSettings).map((r) => ({ ...r })))
                          setCodSettingsFeedback(null)
                        }}
                      >
                        Réinitialiser
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className={cn(academyPrimarySolidButtonClass, 'w-full px-4 sm:w-auto')}
                        disabled={codSettingsSaving || !markMenuDirty}
                        onClick={() => void saveCodMarkMenu()}
                      >
                        {codSettingsSaving ? (
                          <>
                            <Loader2 className="size-4 animate-spin" aria-hidden />
                            Enregistrement…
                          </>
                        ) : (
                          'Enregistrer le menu'
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 border-t border-border pt-5">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-foreground">Motifs d’annulation</h3>
                    <p className="text-xs text-muted-foreground">
                      Libellés du menu annulation. Les motifs intégrés
                      (cadenas) sont fixes ; utilisez « Ajouter » pour les vôtres.
                    </p>
                  </div>
                  <div
                    ref={disqualMenuScrollRef}
                    className="max-h-[min(360px,50vh)] overflow-auto rounded-xl border border-border/90 bg-muted/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] dark:bg-muted/10 dark:shadow-none"
                  >
                    <Table>
                      <TableHeader>
                        <TableRow className="sticky top-0 z-10 border-b bg-muted/90 backdrop-blur-sm hover:bg-muted/90 dark:bg-muted/80">
                          <TableHead className="min-w-[14rem] py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Libellé
                          </TableHead>
                          <TableHead className="w-[4rem] py-2.5 text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            <span className="sr-only">Actions</span>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {disqualMenuLocal.length === 0 ? (
                          <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={2} className="py-8 text-center text-sm text-muted-foreground">
                              Aucune ligne — ajoutez puis enregistrez.
                            </TableCell>
                          </TableRow>
                        ) : (
                          disqualMenuLocal.map((row, i) => {
                            const isBuiltIn = isCodBuiltInDisqualReasonId(row.id)
                            return (
                            <TableRow
                              key={row.id}
                              data-cod-disqual-row={row.id}
                              className={cn(
                                'border-border/60 hover:bg-background/80 dark:hover:bg-muted/30',
                                isBuiltIn && 'bg-muted/[0.12] dark:bg-muted/15',
                              )}
                            >
                              <TableCell className="py-2.5">
                                <Input
                                  type="text"
                                  value={row.label}
                                  onChange={(e) => {
                                    const next = [...disqualMenuLocal]
                                    next[i] = { ...next[i], label: e.target.value }
                                    setDisqualMenuLocal(next)
                                  }}
                                  disabled={codSettingsSaving || isBuiltIn}
                                  className={cn(
                                    'h-9 min-w-0 border-border/80 text-sm shadow-xs',
                                    isBuiltIn ? 'bg-muted/30 text-foreground' : 'bg-card',
                                  )}
                                  maxLength={200}
                                  placeholder="Libellé dans le menu"
                                  aria-label={
                                    isBuiltIn ? `Motif intégré : ${row.label}` : `Libellé motif ${i + 1}`
                                  }
                                />
                              </TableCell>
                              <TableCell className="py-2.5 text-end align-middle">
                                {isBuiltIn ? (
                                  <span
                                    className="inline-flex size-9 items-center justify-center text-muted-foreground"
                                    title="Motif intégré (non modifiable)"
                                  >
                                    <Lock className="size-4 shrink-0" aria-hidden />
                                    <span className="sr-only">Motif intégré, non supprimable</span>
                                  </span>
                                ) : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  className="text-destructive hover:text-destructive"
                                  disabled={codSettingsSaving}
                                  onClick={() => {
                                    setDisqualMenuLocal((prev) => prev.filter((_, j) => j !== i))
                                  }}
                                  aria-label="Retirer cette ligne"
                                >
                                  <Trash2 className="size-4" aria-hidden />
                                </Button>
                                )}
                              </TableCell>
                            </TableRow>
                            )
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full gap-1.5 sm:w-auto"
                      disabled={codSettingsSaving}
                      onClick={() => {
                        setCodSettingsFeedback(null)
                        const id = newCodSettingsRowId()
                        const slug = newCodDisqualMenuStoredSlug()
                        codSettingsRowFocusRef.current = { section: 'disqual', id }
                        setDisqualMenuLocal((prev) => [...prev, { id, slug, label: '' }])
                      }}
                    >
                      <Plus className="size-4" aria-hidden />
                      Ajouter
                    </Button>
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full sm:w-auto"
                        disabled={codSettingsSaving || !disqualMenuDirty}
                        onClick={() => {
                          if (!codSettings) return
                          setDisqualMenuLocal(
                            deriveCodDisqualReasonItemsForUi(codSettings).map((r) => ({ ...r })),
                          )
                          setCodSettingsFeedback(null)
                        }}
                      >
                        Réinitialiser
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className={cn(academyPrimarySolidButtonClass, 'w-full px-4 sm:w-auto')}
                        disabled={codSettingsSaving || !disqualMenuDirty}
                        onClick={() => void saveCodDisqualReasonMenu()}
                      >
                        {codSettingsSaving ? (
                          <>
                            <Loader2 className="size-4 animate-spin" aria-hidden />
                            Enregistrement…
                          </>
                        ) : (
                          'Enregistrer les motifs'
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 border-t border-border pt-5">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-foreground">Motifs d’achat</h3>
                    <p className="text-xs text-muted-foreground">
                      Suggestions dans « Confirmer la commande ». Liste vide = champ masqué pour les agents. Les
                      suggestions intégrées (cadenas) sont fixes ; utilisez « Ajouter » pour les vôtres.
                    </p>
                  </div>
                  <div
                    ref={purchaseReasonsScrollRef}
                    className="max-h-[min(360px,50vh)] overflow-auto rounded-xl border border-border/90 bg-muted/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] dark:bg-muted/10 dark:shadow-none"
                  >
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="min-w-[16rem] py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Libellé
                          </TableHead>
                          <TableHead className="w-[4rem] py-2.5 text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            <span className="sr-only">Actions</span>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {purchaseReasonsLocal.length === 0 ? (
                          <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={2} className="py-8 text-center text-sm text-muted-foreground">
                              Aucun motif — champ masqué pour les agents. Utilisez « Ajouter » pour en proposer.
                            </TableCell>
                          </TableRow>
                        ) : (
                          purchaseReasonsLocal.map((row, i) => {
                            const isBuiltIn = isCodBuiltInPurchaseReasonId(row.id)
                            return (
                            <TableRow
                              key={row.id}
                              data-cod-purchase-row={row.id}
                              className={cn(
                                'border-border/60 hover:bg-background/80 dark:hover:bg-muted/30',
                                isBuiltIn && 'bg-muted/[0.12] dark:bg-muted/15',
                              )}
                            >
                              <TableCell className="py-2.5">
                                <Input
                                  type="text"
                                  value={row.label}
                                  onChange={(e) => {
                                    const next = [...purchaseReasonsLocal]
                                    next[i] = { ...next[i], label: e.target.value }
                                    setPurchaseReasonsLocal(next)
                                  }}
                                  placeholder="Ex. Cadeau, besoin urgent…"
                                  disabled={codSettingsSaving || isBuiltIn}
                                  className={cn(
                                    'h-9 min-w-0 border-border/80 text-sm shadow-xs',
                                    isBuiltIn ? 'bg-muted/30 text-foreground' : 'bg-card',
                                  )}
                                  maxLength={200}
                                  aria-label={
                                    isBuiltIn ? `Motif d’achat intégré : ${row.label}` : `Motif d’achat ${i + 1}`
                                  }
                                />
                              </TableCell>
                              <TableCell className="py-2.5 text-end align-middle">
                                {isBuiltIn ? (
                                  <span
                                    className="inline-flex size-9 items-center justify-center text-muted-foreground"
                                    title="Suggestion intégrée (non modifiable)"
                                  >
                                    <Lock className="size-4 shrink-0" aria-hidden />
                                    <span className="sr-only">Suggestion intégrée, non supprimable</span>
                                  </span>
                                ) : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  className="text-destructive hover:text-destructive"
                                  disabled={codSettingsSaving}
                                  onClick={() => {
                                    setPurchaseReasonsLocal((prev) => prev.filter((_, j) => j !== i))
                                  }}
                                  aria-label="Retirer ce motif"
                                >
                                  <Trash2 className="size-4" aria-hidden />
                                </Button>
                                )}
                              </TableCell>
                            </TableRow>
                            )
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full gap-1.5 sm:w-auto"
                        disabled={codSettingsSaving}
                        onClick={() => {
                          setCodSettingsFeedback(null)
                          const id = newCodSettingsRowId()
                          codSettingsRowFocusRef.current = { section: 'purchase', id }
                          setPurchaseReasonsLocal((prev) => [...prev, { id, label: '' }])
                        }}
                      >
                        <Plus className="size-4" aria-hidden />
                        Ajouter
                      </Button>
                    </div>
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full sm:w-auto"
                        disabled={codSettingsSaving || !purchaseReasonsDirty}
                        onClick={() => {
                          setPurchaseReasonsLocal(
                            deriveCodPurchaseReasonsForUi(codSettings).map((r) => ({ ...r })),
                          )
                          setCodSettingsFeedback(null)
                        }}
                      >
                        Réinitialiser
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className={cn(academyPrimarySolidButtonClass, 'w-full px-4 sm:w-auto')}
                        disabled={codSettingsSaving || !purchaseReasonsDirty}
                        onClick={() => void saveCodPurchaseReasons()}
                      >
                        {codSettingsSaving ? (
                          <>
                            <Loader2 className="size-4 animate-spin" aria-hidden />
                            Enregistrement…
                          </>
                        ) : (
                          'Enregistrer les motifs'
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 border-t border-border pt-5">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-foreground">Commandes manuelles</h3>
                    <p className="text-xs text-muted-foreground">
                      Sources proposées dans « Créer commande ». Les sources intégrées (cadenas) sont fixes ;
                      utilisez « Ajouter » pour les vôtres.
                    </p>
                  </div>
                  <div className="max-h-[min(360px,50vh)] overflow-auto rounded-xl border border-border/90 bg-muted/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] dark:bg-muted/10 dark:shadow-none">
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="min-w-[16rem] py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Libellé
                          </TableHead>
                          <TableHead className="w-[4rem] py-2.5 text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            <span className="sr-only">Actions</span>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {manualSourcesLocal.length === 0 ? (
                          <TableRow className="hover:bg-transparent">
                            <TableCell colSpan={2} className="py-8 text-center text-sm text-muted-foreground">
                              Aucune source — utilisez « Ajouter » pour en proposer.
                            </TableCell>
                          </TableRow>
                        ) : (
                          manualSourcesLocal.map((row, i) => {
                            const isBuiltIn = isCodBuiltInManualOrderSourceId(row.id)
                            return (
                              <TableRow
                                key={row.id}
                                className={cn(
                                  'border-border/60 hover:bg-background/80 dark:hover:bg-muted/30',
                                  isBuiltIn && 'bg-muted/[0.12] dark:bg-muted/15',
                                )}
                              >
                                <TableCell className="py-2.5">
                                  <Input
                                    id={`${codManualOrderSettingsFormId}-src-${row.id}`}
                                    type="text"
                                    value={row.label}
                                    onChange={(e) => {
                                      const next = [...manualSourcesLocal]
                                      next[i] = { ...next[i], label: e.target.value }
                                      setManualSourcesLocal(next)
                                    }}
                                    placeholder="Ex. Boutique physique"
                                    disabled={codSettingsSaving || isBuiltIn}
                                    className={cn(
                                      'h-9 min-w-0 border-border/80 text-sm shadow-xs',
                                      isBuiltIn ? 'bg-muted/30 text-foreground' : 'bg-card',
                                    )}
                                    maxLength={120}
                                    autoComplete="off"
                                    aria-label={
                                      isBuiltIn
                                        ? `Source intégrée : ${row.label}`
                                        : `Source personnalisée ${i + 1}`
                                    }
                                  />
                                </TableCell>
                                <TableCell className="py-2.5 text-end align-middle">
                                  {isBuiltIn ? (
                                    <span
                                      className="inline-flex size-9 items-center justify-center text-muted-foreground"
                                      title="Suggestion intégrée (non modifiable)"
                                    >
                                      <Lock className="size-4 shrink-0" aria-hidden />
                                      <span className="sr-only">Suggestion intégrée, non supprimable</span>
                                    </span>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      className="text-destructive hover:text-destructive"
                                      disabled={codSettingsSaving}
                                      onClick={() => {
                                        setManualSourcesLocal((prev) => prev.filter((_, j) => j !== i))
                                      }}
                                      aria-label="Retirer cette source"
                                    >
                                      <Trash2 className="size-4" aria-hidden />
                                    </Button>
                                  )}
                                </TableCell>
                              </TableRow>
                            )
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full gap-1.5 sm:w-auto"
                      disabled={codSettingsSaving}
                      onClick={() => {
                        setCodSettingsFeedback(null)
                        setManualSourcesLocal((prev) => [
                          ...prev,
                          { id: newCodSettingsRowId(), label: '' },
                        ])
                      }}
                    >
                      <Plus className="size-4" aria-hidden />
                      Ajouter
                    </Button>
                  </div>
                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full sm:w-auto"
                      disabled={codSettingsSaving || !manualOrderSettingsDirty}
                      onClick={() => {
                        if (!codSettings) return
                        setManualSourcesLocal(deriveManualOrderSourcesForUi(codSettings).map((r) => ({ ...r })))
                        setCodSettingsFeedback(null)
                      }}
                    >
                      Réinitialiser
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className={cn(academyPrimarySolidButtonClass, 'w-full px-4 sm:w-auto')}
                      disabled={codSettingsSaving || !manualOrderSettingsDirty}
                      onClick={() => void saveCodManualOrderSettings()}
                    >
                      {codSettingsSaving ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden />
                          Enregistrement…
                        </>
                      ) : (
                        'Enregistrer les commandes manuelles'
                      )}
                    </Button>
                  </div>
                </div>

                {codSettingsFeedback ? (
                  <p
                    className={cn(
                      'text-sm',
                      codSettingsFeedback.type === 'ok' ? academySuccessText : 'text-destructive',
                    )}
                    role={codSettingsFeedback.type === 'err' ? 'alert' : 'status'}
                  >
                    {codSettingsFeedback.text}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>

  )
}
