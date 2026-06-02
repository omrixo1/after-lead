import { KeyRound, Loader2, Package, RefreshCw, ShoppingBag } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/auth/auth-context'
import { IntegrationAppCardHeader } from '@/components/integrations/integration-app-card-header'
import { PrestaShopBrandBadge } from '@/components/icons/PrestaShopLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  connectPrestaShop,
  disconnectPrestaShop,
  getPrestaShopStatus,
} from '@/lib/prestashop-api'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { LEGAL } from '@/lib/legal-constants'
import { cn } from '@/lib/utils'

const PRESTASHOP_FEATURES = [
  {
    icon: ShoppingBag,
    title: 'Commandes & COD',
    description:
      'Import automatique des commandes PrestaShop, y compris le paiement à la livraison.',
  },
  {
    icon: Package,
    title: 'Catalogue produits',
    description: 'Synchronisation du catalogue (produits et déclinaisons) vers l’inventaire ERP.',
  },
  {
    icon: RefreshCw,
    title: 'Synchro continue',
    description: 'Rafraîchissement automatique toutes les 5 minutes via l’API webservice.',
  },
] as const

export function PrestaShopIntegrationsPage() {
  const { token } = useAuth()
  const [siteUrl, setSiteUrl] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveOk, setSaveOk] = useState(false)

  const statusQ = useQuery({
    queryKey: ['prestashop-status'],
    queryFn: () => getPrestaShopStatus(token!),
    enabled: Boolean(token),
  })

  const connected = statusQ.data?.connected === true
  const integrationId =
    statusQ.data?.connected === true ? statusQ.data.integrationId : null

  useEffect(() => {
    if (connected && statusQ.data?.connected) {
      setSiteUrl(statusQ.data.siteUrl ?? '')
    }
  }, [connected, statusQ.data])

  const connect = useCallback(async () => {
    if (!token || !siteUrl.trim() || !apiKey.trim()) return
    setSaving(true)
    setSaveError(null)
    setSaveOk(false)
    try {
      await connectPrestaShop(token, {
        siteUrl: siteUrl.trim(),
        apiKey: apiKey.trim(),
      })
      setApiKey('')
      setSaveOk(true)
      await statusQ.refetch()
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Connexion impossible.')
    } finally {
      setSaving(false)
    }
  }, [token, siteUrl, apiKey, statusQ])

  const disconnect = useCallback(async () => {
    if (!token || !integrationId) return
    setSaving(true)
    setSaveError(null)
    try {
      await disconnectPrestaShop(token, integrationId)
      setSaveOk(false)
      await statusQ.refetch()
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Déconnexion impossible.')
    } finally {
      setSaving(false)
    }
  }, [token, integrationId, statusQ])

  return (
    <article className={cn(academyCard)}>
      <IntegrationAppCardHeader
        icon={<PrestaShopBrandBadge size="header" />}
        title="PrestaShop"
        description={`Synchronisez les commandes de votre boutique PrestaShop avec ${LEGAL.appName}.`}
        status={
          <Badge
            variant="outline"
            className={cn(
              'rounded-md border px-2 py-0.5 text-xs font-medium',
              connected
                ? 'border-[#86EFAC] bg-[#F0FDF4] text-[#166534] dark:border-[#166534] dark:bg-[#14532D]/30 dark:text-[#86EFAC]'
                : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#6B7280] dark:border-border dark:bg-muted/30',
            )}
          >
            {connected ? 'Connecté' : 'Non connecté'}
          </Badge>
        }
      />

      <div className="space-y-5 px-5 py-5">
        <ul className="grid gap-3">
          {PRESTASHOP_FEATURES.map(({ icon: Icon, title, description }) => (
            <li
              key={title}
              className="flex gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]/80 px-4 py-3 dark:border-border dark:bg-muted/15"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#251B5B]/12 dark:bg-[#251B5B]/25">
                <Icon className="size-4 text-[#251B5B] dark:text-[#a5b4fc]" aria-hidden />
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
          <p className="font-medium text-foreground">Obtenir votre clé webservice</p>
          <ol className="mt-2 list-decimal space-y-1 pl-4">
            <li>Back-office → Paramètres avancés → Webservice</li>
            <li>Activez le webservice si nécessaire</li>
            <li>Créez une clé avec accès aux ressources Commandes, Clients, Adresses, Produits</li>
            <li>Copiez la clé générée (32 caractères) — aucun mot de passe requis</li>
          </ol>
        </div>

        {connected && statusQ.data?.connected ? (
          <p className="text-xs text-muted-foreground">
            Boutique :{' '}
            <span className="font-medium text-foreground">{statusQ.data.siteUrl}</span>
            {statusQ.data.lastSyncAt ? (
              <>
                {' '}
                · Dernière synchro :{' '}
                {new Date(statusQ.data.lastSyncAt).toLocaleString('fr-FR')}
              </>
            ) : null}
          </p>
        ) : null}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void connect()
          }}
          className="space-y-3"
        >
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium" htmlFor="ps-site-url">
              URL de la boutique
            </label>
            <Input
              id="ps-site-url"
              type="url"
              placeholder="https://maboutique.com"
              value={siteUrl}
              onChange={(e) => setSiteUrl(e.target.value)}
              disabled={saving}
              className="h-10"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium" htmlFor="ps-api-key">
              Clé webservice
            </label>
            <div className="relative">
              <KeyRound
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                id="ps-api-key"
                type="password"
                placeholder="Clé API PrestaShop"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                disabled={saving}
                className="h-10 pl-9 font-mono text-sm"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button
              type="submit"
              className={cn(academyPrimarySolidButtonClass, 'h-10')}
              disabled={saving || !siteUrl.trim() || !apiKey.trim()}
            >
              {saving ? (
                <>
                  <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
                  Connexion…
                </>
              ) : connected ? (
                'Mettre à jour la connexion'
              ) : (
                'Connecter PrestaShop'
              )}
            </Button>
            {connected && integrationId ? (
              <Button
                type="button"
                variant="outline"
                className="h-10"
                disabled={saving}
                onClick={() => void disconnect()}
              >
                Déconnecter
              </Button>
            ) : null}
          </div>
        </form>

        {saveError ? (
          <p className="text-xs text-destructive" role="alert">
            {saveError}
          </p>
        ) : null}
        {saveOk ? (
          <p className="text-xs text-emerald-700 dark:text-emerald-300" role="status">
            PrestaShop connecté. Les commandes se synchronisent automatiquement (synchro toutes les
            5 minutes).
          </p>
        ) : null}
      </div>
    </article>
  )
}
