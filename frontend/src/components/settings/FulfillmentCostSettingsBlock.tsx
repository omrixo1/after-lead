import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Lock, Save } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { PageLogoLoader } from '@/components/shared/after-lead-loading'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError } from '@/lib/api'
import {
  getFulfillmentAppSettings,
  listFulfillmentPartnerRateCards,
  patchFulfillmentAppSettings,
  type FulfillmentMode,
  type FulfillmentPartnerRateCard,
} from '@/lib/app-settings-api'
import { deliveryCompanyDisplayName } from '@/lib/fulfillment-partner-labels'
import { emitFulfillmentChanged } from '@/lib/fulfillment-events'
import { cn } from '@/lib/utils'
import { fulfillmentCenterDisplayName } from '@/pages/settings/settings-types'

type FulfillmentModeId = FulfillmentMode

function fmtTnd(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return `${n.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 3 })} TND`
}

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

function partnerDisplayName(partnerId: string | null | undefined, fallback: string): string {
  const id = partnerId?.trim()
  if (!id) return fallback
  const fcName = fulfillmentCenterDisplayName(id)
  if (fcName !== id) return fcName
  return deliveryCompanyDisplayName(id)
}

function RateMetric({ label, hint, value }: { label: string; hint?: string; value: string }) {
  return (
    <div
      className="rounded-lg border border-border/50 bg-muted/25 px-3 py-2 dark:bg-muted/15"
      title={hint}
    >
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-foreground">{value}</p>
      {hint ? <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground/80">{hint}</p> : null}
    </div>
  )
}

function SectionDivider() {
  return <div className="border-t border-border/60" role="presentation" />
}

type Props = {
  token: string
  channelIntegrationId: string
  configMode: FulfillmentModeId
  fulfillmentCenterConfirmationMode?: 'INTERNAL_TEAM' | 'FULFILLMENT_CENTER' | null
  selectedFulfillmentCenterId?: string | null
  selectedDeliveryCompanyId?: string | null
}

export function FulfillmentCostSettingsBlock({
  token,
  channelIntegrationId,
  configMode,
  fulfillmentCenterConfirmationMode,
  selectedFulfillmentCenterId,
  selectedDeliveryCompanyId,
}: Props) {
  const qc = useQueryClient()

  const rateCardsQ = useQuery({
    queryKey: ['fulfillment-partner-rate-cards'],
    queryFn: () => listFulfillmentPartnerRateCards(token),
    enabled: Boolean(token) && (configMode === 'LIVRAISON_EXTERNE' || configMode === 'FULFILLMENT_CENTER'),
    staleTime: 5 * 60 * 1000,
  })

  const settingsQ = useQuery({
    queryKey: ['fulfillment-costs', channelIntegrationId],
    queryFn: () => getFulfillmentAppSettings(token, { channelIntegrationId, force: true }),
    enabled: Boolean(token && channelIntegrationId),
  })

  const [pricing, setPricing] = useState<'INCLUDED' | 'SEPARATE'>('INCLUDED')
  const [feeCharged, setFeeCharged] = useState('')
  const [pricingErr, setPricingErr] = useState<string | null>(null)

  useEffect(() => {
    const d = settingsQ.data
    if (!d) return
    setPricing(d.deliveryPricingModel === 'SEPARATE' ? 'SEPARATE' : 'INCLUDED')
    setFeeCharged(fmtDraft(d.deliveryFeeChargedTnd ?? undefined))
  }, [settingsQ.data])

  const byPartnerId = useMemo(() => {
    const map = new Map<string, FulfillmentPartnerRateCard>()
    for (const row of rateCardsQ.data ?? []) {
      map.set(row.partnerId, row)
    }
    return map
  }, [rateCardsQ.data])

  const fcPartnerId = selectedFulfillmentCenterId?.trim() || ''
  const fcCard = fcPartnerId ? byPartnerId.get(fcPartnerId) : undefined
  const carrierPartnerId = selectedDeliveryCompanyId?.trim() || ''
  const carrierCard = carrierPartnerId ? byPartnerId.get(carrierPartnerId) : undefined

  const fcConfirmsOrders = fulfillmentCenterConfirmationMode === 'FULFILLMENT_CENTER'
  const showPartnerRateCards =
    configMode === 'LIVRAISON_EXTERNE' || configMode === 'FULFILLMENT_CENTER'
  const showDeliveryPricing =
    configMode === 'LIVRAISON_INTERNE' ||
    configMode === 'LIVRAISON_EXTERNE' ||
    configMode === 'FULFILLMENT_CENTER'

  const savePricing = useMutation({
    mutationFn: async () => {
      setPricingErr(null)
      const body: Parameters<typeof patchFulfillmentAppSettings>[1] = {
        deliveryPricingModel: pricing,
      }
      const fc = parseDraft(feeCharged)
      if (feeCharged.trim() && fc === undefined) throw new Error('Frais client invalides.')
      if (fc !== undefined) body.deliveryFeeChargedTnd = fc
      await patchFulfillmentAppSettings(token, body, { channelIntegrationId })
      emitFulfillmentChanged()
      await qc.invalidateQueries({ queryKey: ['fulfillment-costs', channelIntegrationId] })
    },
    onError: (e) => {
      setPricingErr(
        e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Enregistrement impossible.',
      )
    },
  })

  if ((showPartnerRateCards && rateCardsQ.isPending) || settingsQ.isPending) {
    return (
      <PageLogoLoader variant="inline" className="mt-4 min-h-[min(20vh,160px)] rounded-xl border border-border/70 bg-card" />
    )
  }

  if (showPartnerRateCards && rateCardsQ.isError) {
    return (
      <p className="mt-4 text-xs text-destructive" role="alert">
        Impossible de charger les grilles tarifaires partenaires.
      </p>
    )
  }

  const partnerSectionTitle =
    configMode === 'LIVRAISON_EXTERNE'
      ? `Transporteur · ${partnerDisplayName(carrierPartnerId, 'Non sélectionné')}`
      : `Fulfillment center · ${partnerDisplayName(fcPartnerId, 'Non sélectionné')}`

  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-border/70 bg-card shadow-[0_1px_2px_rgba(31,41,55,0.04)] dark:shadow-none">
      {showPartnerRateCards ? (
        <section className="px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-foreground">{partnerSectionTitle}</h3>
              <p className="text-[11px] text-muted-foreground">Grille After Lead · TND</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              <Lock className="size-3" aria-hidden />
              Lecture seule
            </span>
          </div>

          {configMode === 'LIVRAISON_EXTERNE' ? (
            carrierCard ? (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <RateMetric label="Livraison" value={fmtTnd(carrierCard.externalDeliveryCostTnd)} />
                <RateMetric label="Retour" value={fmtTnd(carrierCard.externalReturnCostTnd)} />
              </div>
            ) : (
              <p className="mt-2 text-[11px] text-muted-foreground">
                Sélectionnez un transporteur pour afficher sa grille.
              </p>
            )
          ) : fcCard ? (
            <>
              <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
                {fcConfirmsOrders
                  ? 'Confirmation COD gérée par le centre.'
                  : 'Confirmation par votre équipe — pas de frais COD partenaire.'}
              </p>
              <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <RateMetric label="Traitement" value={fmtTnd(fcCard.fcHandlingFeeTnd)} />
                <RateMetric label="Emballage" value={fmtTnd(fcCard.fcPackagingFeeTnd)} />
                {fcConfirmsOrders ? (
                  <RateMetric
                    label="Confirmation COD"
                    hint="Par commande confirmée"
                    value={fmtTnd(fcCard.fcConfirmationFeeTnd)}
                  />
                ) : null}
                <RateMetric label="Livraison" value={fmtTnd(fcCard.fcDeliveryFeeTnd)} />
                <RateMetric label="Retour" value={fmtTnd(fcCard.fcReturnFeeTnd)} />
                <RateMetric
                  label="Stockage"
                  hint="Par unité / mois"
                  value={fmtTnd(fcCard.fcStorageFeeTnd)}
                />
              </div>
            </>
          ) : (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Sélectionnez un fulfillment center pour afficher sa grille.
            </p>
          )}
        </section>
      ) : null}

      {showDeliveryPricing ? (
        <>
          {showPartnerRateCards ? <SectionDivider /> : null}
          <section className="px-4 py-3.5 sm:px-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Facturation livraison</h3>
                <p className="text-[11px] text-muted-foreground">Paramètre boutique</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 shrink-0 gap-1.5 px-2.5 text-xs"
                disabled={savePricing.isPending}
                onClick={() => void savePricing.mutateAsync().catch(() => null)}
              >
                {savePricing.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Save className="size-3.5" aria-hidden />
                )}
                Enregistrer
              </Button>
            </div>

            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <div
                className="inline-flex w-full max-w-md rounded-lg border border-input bg-muted/20 p-0.5 sm:w-auto"
                role="group"
                aria-label="Modèle de prix livraison"
              >
                {(
                  [
                    ['INCLUDED', 'Incluse au produit'],
                    ['SEPARATE', 'Facturée à part'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={pricing === value}
                    className={cn(
                      'flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors sm:flex-none',
                      pricing === value
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                    onClick={() => setPricing(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {pricing === 'SEPARATE' ? (
                <label className="flex min-w-[9rem] flex-1 items-center gap-2 sm:max-w-[12rem]">
                  <span className="shrink-0 text-[11px] font-medium text-muted-foreground">Frais client</span>
                  <Input
                    className="h-8 font-mono text-sm"
                    value={feeCharged}
                    onChange={(e) => setFeeCharged(e.target.value)}
                    inputMode="decimal"
                    placeholder="0"
                    aria-label="Frais client en TND"
                  />
                </label>
              ) : null}
            </div>

            {pricingErr ? (
              <p className="mt-2 text-xs text-destructive" role="alert">
                {pricingErr}
              </p>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  )
}
