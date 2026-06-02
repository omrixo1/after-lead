import { ArrowUpRight, KeyRound, Loader2, Package, Phone, Truck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/auth/auth-context'
import { IntegrationAppCardHeader } from '@/components/integrations/integration-app-card-header'
import { ShipperBrandBadge } from '@/components/icons/ShipperLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  getMyFulfillmentPartnerCredential,
  patchMyFulfillmentPartnerCredential,
  userFulfillmentPartnerCredentialQueryKey,
} from '@/lib/user-fulfillment-partner-credentials-api'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { LEGAL } from '@/lib/legal-constants'
import { cn } from '@/lib/utils'

const SHIPPER_FEATURES = [
  {
    icon: Package,
    title: 'Préparation & stock',
    description: 'Fulfillment center pour stocker, préparer et expédier vos commandes.',
  },
  {
    icon: Truck,
    title: 'Livraison partenaire',
    description: 'Remise aux transporteurs et suivi des colis depuis votre flux ERP.',
  },
  {
    icon: Phone,
    title: 'Confirmation téléphonique',
    description: 'Option pour que Shipper ou votre équipe confirme les commandes par appel.',
  },
] as const

export function ShipperIntegrationsPage() {
  const { token, user } = useAuth()
  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveOk, setSaveOk] = useState(false)

  const credentialQ = useQuery({
    queryKey: userFulfillmentPartnerCredentialQueryKey(user?.id),
    queryFn: () => getMyFulfillmentPartnerCredential(token!),
    enabled: Boolean(token),
  })

  const configured = credentialQ.data?.configured ?? false

  useEffect(() => {
    setApiKeyDraft('')
    setSaveOk(false)
  }, [configured])

  const saveKey = useCallback(async () => {
    if (!token || !apiKeyDraft.trim()) return
    setSaving(true)
    setSaveError(null)
    setSaveOk(false)
    try {
      await patchMyFulfillmentPartnerCredential(token, { apiKey: apiKeyDraft.trim() })
      setApiKeyDraft('')
      setSaveOk(true)
      await credentialQ.refetch()
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Enregistrement impossible.')
    } finally {
      setSaving(false)
    }
  }, [token, apiKeyDraft, credentialQ])

  return (
    <article className={cn(academyCard)}>
      <IntegrationAppCardHeader
        icon={<ShipperBrandBadge size="header" />}
        title="Shipper"
        description={`Connectez le centre de fulfillment Shipper à ${LEGAL.appName} pour la préparation et l’expédition de vos commandes.`}
        status={
          <Badge
            variant="outline"
            className={cn(
              'rounded-md border px-2 py-0.5 text-xs font-medium',
              configured
                ? 'border-[#86EFAC] bg-[#F0FDF4] text-[#166534] dark:border-[#166534] dark:bg-[#14532D]/30 dark:text-[#86EFAC]'
                : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#6B7280] dark:border-border dark:bg-muted/30',
            )}
          >
            {configured ? 'Connecté' : 'Non connecté'}
          </Badge>
        }
        actions={
          <Button
            type="button"
            className={cn(academyPrimarySolidButtonClass, 'h-9 rounded-lg px-3.5 text-xs sm:h-10 sm:px-4 sm:text-sm')}
            asChild
          >
            <Link to="/settings/fulfillment">
              Configurer le fulfillment
              <ArrowUpRight className="ml-1.5 size-4 shrink-0 stroke-white text-white" aria-hidden />
            </Link>
          </Button>
        }
      />

      <div className="space-y-5 px-5 py-5">
        <ul className="grid gap-3">
          {SHIPPER_FEATURES.map(({ icon: Icon, title, description }) => (
            <li
              key={title}
              className="flex gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]/80 px-4 py-3 dark:border-border dark:bg-muted/15"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#7ddb40]/15 dark:bg-[#7ddb40]/20">
                <Icon className="size-4 text-[#163300] dark:text-[#7ddb40]" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">{title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                  {description}
                </p>
              </div>
            </li>
          ))}
        </ul>

        <div className="rounded-lg border border-border/80 bg-muted/20 p-4 text-xs leading-relaxed text-muted-foreground dark:bg-muted/10">
          <p className="font-medium text-foreground">Obtenir votre clé API</p>
          <ol className="mt-2 list-decimal space-y-1 pl-4">
            <li>Connectez-vous sur <span className="font-medium text-foreground">shipper.network</span></li>
            <li>Ouvrez la section <span className="font-medium text-foreground">API</span></li>
            <li>Cliquez sur « Générer une clé API »</li>
            <li>Copiez la clé et collez-la ci-dessous (liée à votre compte {LEGAL.appName})</li>
          </ol>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            void saveKey()
          }}
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 space-y-1.5">
              <label
                className="text-[11px] font-medium text-[#1F2937] dark:text-foreground"
                htmlFor="shipper-api-key"
              >
                Clé API Shipper
              </label>
              <div className="relative">
                <KeyRound
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9CA3AF] dark:text-muted-foreground"
                  aria-hidden
                />
                <Input
                  id="shipper-api-key"
                  type="password"
                  placeholder={configured ? 'Remplacer la clé…' : 'Collez votre clé API Shipper'}
                  value={apiKeyDraft}
                  onChange={(event) => setApiKeyDraft(event.target.value)}
                  className="h-10 rounded-lg border-[#E5E7EB] pl-9 font-mono text-sm dark:border-border"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={saving}
                />
              </div>
            </div>
            <Button
              type="submit"
              className={cn(
                academyPrimarySolidButtonClass,
                'h-10 w-full shrink-0 px-5 font-medium sm:w-auto',
              )}
              disabled={!apiKeyDraft.trim() || saving}
            >
              {saving ? (
                <>
                  <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
                  Enregistrement…
                </>
              ) : (
                'Enregistrer la clé'
              )}
            </Button>
          </div>
        </form>

        {saveError ? (
          <p className="text-xs text-destructive" role="alert">
            {saveError}
          </p>
        ) : null}
        {saveOk ? (
          <p className="text-xs text-emerald-700 dark:text-emerald-300" role="status">
            Clé API enregistrée sur votre compte. Les confirmations « Fulfillment center » utiliseront
            cette clé (ou celle d’un administrateur de l’organisation si vous n’en avez pas).
          </p>
        ) : null}

        <p className="text-xs leading-relaxed text-[#6B7280] dark:text-muted-foreground">
          Activez le mode <span className="font-medium text-foreground">Fulfillment center</span> dans les
          paramètres fulfillment et sélectionnez Shipper. Lors d&apos;une confirmation COD avec ce mode, la
          commande est transmise automatiquement à Shipper pour préparation et expédition.
        </p>
      </div>
    </article>
  )
}
