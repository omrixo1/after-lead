import { KeyRound, Loader2, Package, RefreshCw, ShoppingBag } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/auth/auth-context'
import { IntegrationAppCardHeader } from '@/components/integrations/integration-app-card-header'
import { WooCommerceBrandBadge } from '@/components/icons/WooCommerceLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  connectWooCommerce,
  disconnectWooCommerce,
  getWooCommerceStatus,
} from '@/lib/woocommerce-api'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { LEGAL } from '@/lib/legal-constants'
import { cn } from '@/lib/utils'

const WOOCOMMERCE_FEATURES = [
  {
    icon: ShoppingBag,
    title: 'Commandes & COD',
    description:
      'Import automatique des commandes WooCommerce, y compris le paiement à la livraison.',
  },
  {
    icon: Package,
    title: 'Catalogue produits',
    description: 'Synchronisation du catalogue vers l’inventaire ERP.',
  },
  {
    icon: RefreshCw,
    title: 'Synchro continue',
    description: 'Webhooks en temps réel et rafraîchissement toutes les 5 minutes.',
  },
] as const

export function WooCommerceIntegrationsPage() {
  const { token } = useAuth()
  const [siteUrl, setSiteUrl] = useState('')
  const [consumerKey, setConsumerKey] = useState('')
  const [consumerSecret, setConsumerSecret] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveOk, setSaveOk] = useState(false)

  const statusQ = useQuery({
    queryKey: ['woocommerce-status'],
    queryFn: () => getWooCommerceStatus(token!),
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
    if (!token || !siteUrl.trim() || !consumerKey.trim() || !consumerSecret.trim()) return
    setSaving(true)
    setSaveError(null)
    setSaveOk(false)
    try {
      await connectWooCommerce(token, {
        siteUrl: siteUrl.trim(),
        consumerKey: consumerKey.trim(),
        consumerSecret: consumerSecret.trim(),
      })
      setConsumerKey('')
      setConsumerSecret('')
      setSaveOk(true)
      await statusQ.refetch()
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Connexion impossible.')
    } finally {
      setSaving(false)
    }
  }, [token, siteUrl, consumerKey, consumerSecret, statusQ])

  const disconnect = useCallback(async () => {
    if (!token || !integrationId) return
    setSaving(true)
    setSaveError(null)
    try {
      await disconnectWooCommerce(token, integrationId)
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
        icon={<WooCommerceBrandBadge size="header" />}
        title="WooCommerce"
        description={`Synchronisez les commandes de votre boutique WooCommerce avec ${LEGAL.appName}.`}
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
          {WOOCOMMERCE_FEATURES.map(({ icon: Icon, title, description }) => (
            <li
              key={title}
              className="flex gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]/80 px-4 py-3 dark:border-border dark:bg-muted/15"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#7F54B3]/15 dark:bg-[#7F54B3]/25">
                <Icon className="size-4 text-[#7F54B3] dark:text-[#a78bfa]" aria-hidden />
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
          <p className="font-medium text-foreground">Obtenir vos clés API</p>
          <ol className="mt-2 list-decimal space-y-1 pl-4">
            <li>WooCommerce → Réglages → Avancé → REST API</li>
            <li>Cliquez sur « Ajouter une clé »</li>
            <li>Description : After Lead — Utilisateur : administrateur</li>
            <li>Permissions : Lecture/écriture</li>
            <li>Générez et copiez la clé consommateur et le secret</li>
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
            <label className="text-[11px] font-medium" htmlFor="woo-site-url">
              URL du site
            </label>
            <Input
              id="woo-site-url"
              type="url"
              placeholder="https://maboutique.com"
              value={siteUrl}
              onChange={(e) => setSiteUrl(e.target.value)}
              disabled={saving}
              className="h-10"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium" htmlFor="woo-consumer-key">
              Consumer key (ck_…)
            </label>
            <div className="relative">
              <KeyRound
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                id="woo-consumer-key"
                type="password"
                placeholder="ck_…"
                value={consumerKey}
                onChange={(e) => setConsumerKey(e.target.value)}
                disabled={saving}
                className="h-10 pl-9 font-mono text-sm"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium" htmlFor="woo-consumer-secret">
              Consumer secret (cs_…)
            </label>
            <Input
              id="woo-consumer-secret"
              type="password"
              placeholder="cs_…"
              value={consumerSecret}
              onChange={(e) => setConsumerSecret(e.target.value)}
              disabled={saving}
              className="h-10 font-mono text-sm"
              autoComplete="off"
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button
              type="submit"
              className={cn(academyPrimarySolidButtonClass, 'h-10')}
              disabled={
                saving || !siteUrl.trim() || !consumerKey.trim() || !consumerSecret.trim()
              }
            >
              {saving ? (
                <>
                  <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
                  Connexion…
                </>
              ) : connected ? (
                'Mettre à jour la connexion'
              ) : (
                'Connecter WooCommerce'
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
            WooCommerce connecté. Les commandes se synchronisent automatiquement (webhooks + synchro
            toutes les 5 minutes).
          </p>
        ) : null}
      </div>
    </article>
  )
}
