import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Save } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError } from '@/lib/api'
import { getFulfillmentAppSettings, patchFulfillmentAppSettings, type FulfillmentMode } from '@/lib/app-settings-api'
import { emitFulfillmentChanged } from '@/lib/fulfillment-events'
import { cn } from '@/lib/utils'

type FulfillmentModeId = FulfillmentMode

function fmtDraft(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return ''
  return String(n)
}

function parseDraft(raw: string): number | undefined {
  const t = raw.trim().replace(/\s/g, '').replace(',', '.')
  if (t === '') return undefined
  const n = Number.parseFloat(t)
  if (!Number.isFinite(n) || n < 0) return undefined
  return Math.round(n * 1000) / 1000
}

type Props = {
  token: string
  channelIntegrationId: string
  activeModes: Set<FulfillmentModeId>
  fulfillmentCenterConfirmationMode?: 'INTERNAL_TEAM' | 'FULFILLMENT_CENTER' | null
}

function CostField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string
  hint?: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <label className="text-xs text-muted-foreground">
      {label}
      {hint ? <span className="mt-0.5 block font-normal text-[11px] text-muted-foreground/80">{hint}</span> : null}
      <Input className="mt-1 h-9 font-mono" value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" />
    </label>
  )
}

export function FulfillmentCostSettingsBlock({
  token,
  channelIntegrationId,
  activeModes,
  fulfillmentCenterConfirmationMode,
}: Props) {
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: ['fulfillment-costs', channelIntegrationId],
    queryFn: () => getFulfillmentAppSettings(token, { channelIntegrationId, force: true }),
    enabled: Boolean(token && channelIntegrationId),
  })

  const [intDel, setIntDel] = useState('')
  const [intRet, setIntRet] = useState('')
  const [extDel, setExtDel] = useState('')
  const [extRet, setExtRet] = useState('')
  const [extPack, setExtPack] = useState('')
  const [pricing, setPricing] = useState<'INCLUDED' | 'SEPARATE'>('INCLUDED')
  const [feeCharged, setFeeCharged] = useState('')
  const [fcH, setFcH] = useState('')
  const [fcP, setFcP] = useState('')
  const [fcConf, setFcConf] = useState('')
  const [fcD, setFcD] = useState('')
  const [fcR, setFcR] = useState('')
  const [fcS, setFcS] = useState('')
  const [err, setErr] = useState<string | null>(null)

  const fcConfirmsOrders = fulfillmentCenterConfirmationMode === 'FULFILLMENT_CENTER'

  useEffect(() => {
    const d = q.data
    if (!d) return
    setIntDel(fmtDraft(d.internalDeliveryCostTnd ?? undefined))
    setIntRet(fmtDraft(d.internalReturnCostTnd ?? undefined))
    setExtDel(fmtDraft(d.externalDeliveryCostTnd ?? undefined))
    setExtRet(fmtDraft(d.externalReturnCostTnd ?? undefined))
    setExtPack(fmtDraft(d.externalPackagingFeeTnd ?? undefined))
    setPricing(d.deliveryPricingModel === 'SEPARATE' ? 'SEPARATE' : 'INCLUDED')
    setFeeCharged(fmtDraft(d.deliveryFeeChargedTnd ?? undefined))
    setFcH(fmtDraft(d.fcHandlingFeeTnd ?? undefined))
    setFcP(fmtDraft(d.fcPackagingFeeTnd ?? undefined))
    setFcConf(fmtDraft(d.fcConfirmationFeeTnd ?? undefined))
    setFcD(fmtDraft(d.fcDeliveryFeeTnd ?? undefined))
    setFcR(fmtDraft(d.fcReturnFeeTnd ?? undefined))
    setFcS(fmtDraft(d.fcStorageFeeTnd ?? undefined))
  }, [q.data])

  const save = useMutation({
    mutationFn: async () => {
      setErr(null)
      const body: Parameters<typeof patchFulfillmentAppSettings>[1] = {}
      if (activeModes.has('LIVRAISON_INTERNE')) {
        const a = parseDraft(intDel)
        const b = parseDraft(intRet)
        if (intDel.trim() && a === undefined) throw new Error('Coût livraison interne invalide.')
        if (intRet.trim() && b === undefined) throw new Error('Coût retour interne invalide.')
        if (a !== undefined) body.internalDeliveryCostTnd = a
        if (b !== undefined) body.internalReturnCostTnd = b
      }
      if (activeModes.has('LIVRAISON_EXTERNE')) {
        const a = parseDraft(extDel)
        const b = parseDraft(extRet)
        const c = parseDraft(extPack)
        if (extDel.trim() && a === undefined) throw new Error('Frais transporteur livraison invalides.')
        if (extRet.trim() && b === undefined) throw new Error('Frais transporteur retour invalides.')
        if (extPack.trim() && c === undefined) throw new Error('Frais emballage (transporteur) invalides.')
        if (a !== undefined) body.externalDeliveryCostTnd = a
        if (b !== undefined) body.externalReturnCostTnd = b
        if (c !== undefined) body.externalPackagingFeeTnd = c
      }
      if (activeModes.has('LIVRAISON_INTERNE') || activeModes.has('LIVRAISON_EXTERNE')) {
        body.deliveryPricingModel = pricing
        const fc = parseDraft(feeCharged)
        if (feeCharged.trim() && fc === undefined) throw new Error('Frais client invalides.')
        if (fc !== undefined) body.deliveryFeeChargedTnd = fc
      }
      if (activeModes.has('FULFILLMENT_CENTER')) {
        const fcFields: Array<[string, keyof Parameters<typeof patchFulfillmentAppSettings>[1], string]> = [
          [fcH, 'fcHandlingFeeTnd', 'Traitement'],
          [fcP, 'fcPackagingFeeTnd', 'Emballage'],
          [fcD, 'fcDeliveryFeeTnd', 'Livraison'],
          [fcR, 'fcReturnFeeTnd', 'Retour'],
          [fcS, 'fcStorageFeeTnd', 'Stockage'],
        ]
        if (fcConfirmsOrders) {
          fcFields.splice(2, 0, [fcConf, 'fcConfirmationFeeTnd', 'Confirmation COD'])
        }
        for (const [draft, key, label] of fcFields) {
          const v = parseDraft(draft)
          if (draft.trim() && v === undefined) throw new Error(`Montant FC invalide (${label}).`)
          if (v !== undefined) (body as Record<string, number>)[key] = v
        }
      }
      await patchFulfillmentAppSettings(token, body, { channelIntegrationId })
      emitFulfillmentChanged()
      await qc.invalidateQueries({ queryKey: ['fulfillment-costs', channelIntegrationId] })
    },
    onError: (e) => {
      setErr(
        e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Enregistrement impossible.',
      )
    },
  })

  if (q.isPending) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 py-3 text-sm text-muted-foreground dark:border-border dark:bg-card">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Chargement des coûts…
      </div>
    )
  }

  return (
    <div className="mt-4 space-y-4 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/60 p-4 dark:border-border dark:bg-muted/15">
      <div>
        <h3 className="text-sm font-semibold text-[#1F2937] dark:text-foreground">Coûts (TND) — boutique sélectionnée</h3>
        <p className="mt-1 text-xs text-[#6B7280] dark:text-muted-foreground">
          Estimation finance &amp; marges. Laisser un champ vide conserve la valeur actuelle côté serveur pour les montants non saisis.
        </p>
      </div>

      {activeModes.has('LIVRAISON_INTERNE') ? (
        <div className="space-y-2 rounded-lg border border-[#E5E7EB] bg-white p-3 dark:border-border dark:bg-card">
          <p className="text-xs font-semibold text-[#1F2937] dark:text-foreground">Livraison interne</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <CostField label="Coût / livraison" value={intDel} onChange={setIntDel} />
            <CostField label="Coût / retour" value={intRet} onChange={setIntRet} />
          </div>
        </div>
      ) : null}

      {activeModes.has('LIVRAISON_EXTERNE') ? (
        <div className="space-y-2 rounded-lg border border-[#E5E7EB] bg-white p-3 dark:border-border dark:bg-card">
          <p className="text-xs font-semibold text-[#1F2937] dark:text-foreground">Transporteur (stock ERP)</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <CostField label="Frais livraison" value={extDel} onChange={setExtDel} />
            <CostField label="Frais retour" value={extRet} onChange={setExtRet} />
            <CostField
              label="Emballage / commande"
              hint="Préparation avant remise au transporteur"
              value={extPack}
              onChange={setExtPack}
            />
          </div>
        </div>
      ) : null}

      {(activeModes.has('LIVRAISON_INTERNE') || activeModes.has('LIVRAISON_EXTERNE')) && (
        <div className="space-y-2 rounded-lg border border-[#E5E7EB] bg-white p-3 dark:border-border dark:bg-card">
          <p className="text-xs font-semibold">Modèle de prix livraison</p>
          <label className="flex items-center gap-2 text-xs">
            <input type="radio" checked={pricing === 'INCLUDED'} onChange={() => setPricing('INCLUDED')} />
            Incluse dans le prix produit
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input type="radio" checked={pricing === 'SEPARATE'} onChange={() => setPricing('SEPARATE')} />
            Facturée séparément au client
          </label>
          {pricing === 'SEPARATE' ? (
            <CostField label="Frais client (TND)" value={feeCharged} onChange={setFeeCharged} />
          ) : null}
        </div>
      )}

      {activeModes.has('FULFILLMENT_CENTER') ? (
        <div className="space-y-2 rounded-lg border border-[#E5E7EB] bg-white p-3 dark:border-border dark:bg-card">
          <p className="text-xs font-semibold text-[#1F2937] dark:text-foreground">Entrepôt externe (fulfillment)</p>
          {fcConfirmsOrders ? (
            <p className="text-[11px] text-muted-foreground">
              Confirmation COD gérée par le centre — renseignez le frais par appel confirmé.
            </p>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Confirmation par votre équipe — les frais COD ne s&apos;appliquent pas ici.
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <CostField label="Traitement / commande" value={fcH} onChange={setFcH} />
            <CostField label="Emballage / commande" value={fcP} onChange={setFcP} />
            {fcConfirmsOrders ? (
              <CostField
                label="Confirmation COD"
                hint="Par commande confirmée par le FC"
                value={fcConf}
                onChange={setFcConf}
              />
            ) : null}
            <CostField label="Livraison / commande" value={fcD} onChange={setFcD} />
            <CostField label="Retour / commande" value={fcR} onChange={setFcR} />
            <div className="sm:col-span-2">
              <CostField
                label="Stockage"
                hint="Par unité et par mois"
                value={fcS}
                onChange={setFcS}
              />
            </div>
          </div>
        </div>
      ) : null}

      {err ? (
        <p className="text-xs text-destructive" role="alert">
          {err}
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button
          type="button"
          size="sm"
          className={cn('gap-2')}
          disabled={save.isPending}
          onClick={() => void save.mutateAsync().catch(() => null)}
        >
          {save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
          Enregistrer les coûts
        </Button>
      </div>
    </div>
  )
}
