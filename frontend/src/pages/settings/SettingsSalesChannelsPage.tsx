import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, Plus } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { DropdownMenuItem, RowActions, ROW_ACTIONS_COLUMN_CLASS } from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { fetchAppConnections, type AppConnectionRow } from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import {
  CONNECTION_STATE_LABEL,
  INTEGRATION_LABEL,
  createChannel,
  fetchBoutiques,
  fetchChannels,
  setDefaultChannel,
  updateChannel,
  type BoutiqueView,
  type ChannelConnectionState,
  type SalesChannelView,
} from '@/lib/sales-channels-api'
import { cn } from '@/lib/utils'
import {
  SettingsPageSkeleton,
  SettingsToast,
  sx,
  useSettingsToast,
} from '@/pages/settings/settings-ui'

const INTEGRATION_CHOICES: Array<{ id: string; hint: string; soon?: boolean }> = [
  { id: 'shopify', hint: 'Boutique Shopify connectée (1 canal = 1 connexion)' },
  { id: 'woocommerce', hint: 'Site WooCommerce (clés API)' },
  { id: 'manual', hint: 'Commandes saisies à la main' },
  { id: 'custom', hint: 'Formulaire ou API sur mesure', soon: true },
  { id: 'pos', hint: 'Vente en magasin', soon: true },
]

type Draft = {
  id?: string
  name: string
  boutiqueId: string
  integration: string
  connectionId: string
}

function StatePill({ state }: { state: ChannelConnectionState }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[11px] font-medium',
        state === 'connected' && 'bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300',
        state === 'action_required' && 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
        state === 'pending' && 'bg-neutral-100 text-neutral-600 dark:bg-white/[0.06] dark:text-neutral-300',
        (state === 'soon' || state === 'none') && 'bg-neutral-100 text-neutral-500 dark:bg-white/[0.06] dark:text-neutral-400',
      )}
    >
      {CONNECTION_STATE_LABEL[state]}
    </span>
  )
}

export function SettingsSalesChannelsPage() {
  const { token, user } = useAuth()
  const navigate = useNavigate()
  const canManage = canManageApps(user)
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const [items, setItems] = useState<SalesChannelView[]>([])
  const [boutiques, setBoutiques] = useState<BoutiqueView[]>([])
  const [defaultChannelId, setDefaultChannelId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [connections, setConnections] = useState<AppConnectionRow[]>([])
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const linkedConnectionIds = useMemo(
    () => new Set(items.map((c) => c.connection?.id).filter(Boolean) as string[]),
    [items],
  )

  async function load() {
    if (!token) return
    try {
      const [channelsRes, boutiquesRes] = await Promise.all([
        fetchChannels(token),
        fetchBoutiques(token),
      ])
      setItems(channelsRes.items)
      setDefaultChannelId(channelsRes.defaultChannelId)
      setBoutiques(boutiquesRes.items)
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Chargement impossible')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  useEffect(() => {
    if (!token || !draft || (draft.integration !== 'shopify' && draft.integration !== 'woocommerce')) {
      setConnections([])
      return
    }
    fetchAppConnections(token, draft.integration)
      .then(setConnections)
      .catch(() => setConnections([]))
  }, [token, draft?.integration])

  const defaultChannel = items.find((c) => c.id === defaultChannelId) ?? null

  async function save() {
    if (!token || !draft || saving) return
    if (!draft.name.trim()) {
      showError('Le nom du canal est requis')
      return
    }
    if (!draft.boutiqueId) {
      showError('Choisissez une boutique')
      return
    }
    setSaving(true)
    try {
      if (draft.id) {
        await updateChannel(token, draft.id, {
          name: draft.name.trim(),
          boutiqueId: draft.boutiqueId,
          connectionId: draft.connectionId || null,
        })
        showSuccess('Canal modifié')
      } else {
        const created = await createChannel(token, {
          name: draft.name.trim(),
          boutiqueId: draft.boutiqueId,
          integration: draft.integration,
          connectionId: draft.connectionId || null,
        })
        showSuccess('Canal créé')
        setDraft(null)
        await load()
        // Shopify / WooCommerce sans connexion : ouvrir directement le
        // flux de connexion existant.
        if (
          (draft.integration === 'shopify' || draft.integration === 'woocommerce') &&
          !draft.connectionId
        ) {
          navigate(`/app/apps/${draft.integration}`)
          return
        }
        void created
      }
      setDraft(null)
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Enregistrement impossible')
    } finally {
      setSaving(false)
    }
  }

  async function makeDefault(c: SalesChannelView) {
    if (!token) return
    setBusyId(c.id)
    try {
      await setDefaultChannel(token, c.id)
      showSuccess('Canal par défaut mis à jour')
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Action impossible')
    } finally {
      setBusyId(null)
    }
  }

  async function toggleActive(c: SalesChannelView, active: boolean) {
    if (!token) return
    setBusyId(c.id)
    try {
      await updateChannel(token, c.id, { active })
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Action impossible')
    } finally {
      setBusyId(null)
    }
  }

  if (loading) return <SettingsPageSkeleton />
  if (!canManage) {
    return (
      <div className={sx.card}>
        <p className="text-[13.5px] text-neutral-600 dark:text-neutral-300">
          Seuls le propriétaire et les administrateurs peuvent gérer les boutiques et les canaux de
          vente.
        </p>
      </div>
    )
  }

  const selectClass =
    'h-9 w-full rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] font-normal outline-none dark:border-white/10 dark:bg-[#242424]'

  return (
    <div>
      {/* Canal par défaut */}
      <div className={cn(sx.card, 'mb-4 flex flex-wrap items-center gap-3')}>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold text-neutral-900 dark:text-neutral-50">
            Canal par défaut
          </p>
          <p className="text-[12.5px] text-neutral-500 dark:text-neutral-400">
            Utilisé pour les commandes créées à la main quand aucun canal n’est choisi.
          </p>
        </div>
        <select
          aria-label="Canal par défaut"
          className={cn(selectClass, 'w-64')}
          value={defaultChannelId ?? ''}
          onChange={(e) => {
            const target = items.find((c) => c.id === e.target.value)
            if (target) void makeDefault(target)
          }}
        >
          {items
            .filter((c) => c.active)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.boutique.name}
              </option>
            ))}
        </select>
        {defaultChannel ? <StatePill state={defaultChannel.connectionState} /> : null}
      </div>

      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-[13px] text-neutral-500 dark:text-neutral-400">
          Un canal = une source de commandes. Les intégrations connectées (Shopify, WooCommerce)
          ont une connexion chacune.
        </p>
        <button
          type="button"
          onClick={() =>
            setDraft({
              name: '',
              boutiqueId: boutiques.find((b) => b.isDefault)?.id ?? boutiques[0]?.id ?? '',
              integration: 'manual',
              connectionId: '',
            })
          }
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-white hover:opacity-90"
        >
          <Plus className="size-4" /> Nouveau canal
        </button>
      </div>

      <div className={cn(sx.card, 'overflow-hidden p-0')}>
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-[11.5px] uppercase tracking-wide text-neutral-400 dark:border-white/10">
              <th className="px-4 py-2.5 font-medium">Canal</th>
              <th className="px-3 py-2.5 font-medium">Boutique</th>
              <th className="px-3 py-2.5 font-medium">Intégration</th>
              <th className="px-3 py-2.5 font-medium">Commandes</th>
              <th className="px-3 py-2.5 font-medium">Dernière commande</th>
              <th className="px-3 py-2.5 font-medium">Actif</th>
              <th className={ROW_ACTIONS_COLUMN_CLASS}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr
                key={c.id}
                className={cn(
                  'border-b border-neutral-100 last:border-0 dark:border-white/5',
                  !c.active && 'opacity-55',
                )}
              >
                <td className="px-4 py-3">
                  <span className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        'inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-black/5 p-1 dark:border-white/10',
                        appLogoBg(c.integration),
                      )}
                    >
                      <img src={appLogoSrc(c.integration, c.logo ?? undefined)} alt="" className="size-full object-contain" />
                    </span>
                    <span className="font-medium text-neutral-900 dark:text-neutral-50">{c.name}</span>
                    {c.isDefault ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                        Par défaut
                      </span>
                    ) : null}
                  </span>
                </td>
                <td className="px-3 py-3 text-neutral-600 dark:text-neutral-300">{c.boutique.name}</td>
                <td className="px-3 py-3">
                  <span className="flex items-center gap-2">
                    <span className="text-neutral-600 dark:text-neutral-300">
                      {INTEGRATION_LABEL[c.integration] ?? c.integration}
                    </span>
                    <StatePill state={c.connectionState} />
                  </span>
                </td>
                <td className="px-3 py-3 text-neutral-600 dark:text-neutral-300">{c.ordersCount}</td>
                <td className="px-3 py-3 text-neutral-500">
                  {c.lastOrderAt ? new Date(c.lastOrderAt).toLocaleDateString('fr-FR') : '—'}
                </td>
                <td className="px-3 py-3">
                  <Switch
                    size="sm"
                    checked={c.active}
                    disabled={busyId === c.id}
                    onCheckedChange={(checked) => void toggleActive(c, checked)}
                    aria-label={`Activer ${c.name}`}
                  />
                </td>
                <td className={ROW_ACTIONS_COLUMN_CLASS}>
                  <RowActions label={`Actions pour ${c.name}`} disabled={busyId === c.id}>
                    {c.integration === 'shopify' || c.integration === 'woocommerce' ? (
                      <DropdownMenuItem
                        onSelect={() => navigate(`/app/settings/canaux/canaux-vente/${c.id}`)}
                      >
                        Gérer la connexion
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem
                      onSelect={() =>
                        setDraft({
                          id: c.id,
                          name: c.name,
                          boutiqueId: c.boutique.id,
                          integration: c.integration,
                          connectionId: c.connection?.id ?? '',
                        })
                      }
                    >
                      Modifier
                    </DropdownMenuItem>
                    {!c.isDefault ? (
                      <DropdownMenuItem onSelect={() => void makeDefault(c)}>
                        Définir par défaut
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem onSelect={() => void toggleActive(c, !c.active)}>
                      {c.active ? 'Désactiver' : 'Activer'}
                    </DropdownMenuItem>
                  </RowActions>
                </td>
              </tr>
            ))}
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-neutral-400">
                  Aucun canal pour le moment.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <Sheet open={draft !== null} onOpenChange={(open) => !open && setDraft(null)}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{draft?.id ? 'Modifier le canal' : 'Nouveau canal de vente'}</SheetTitle>
            <SheetDescription>
              Nom, boutique et intégration. La connexion se gère ensuite depuis la ligne du canal.
            </SheetDescription>
          </SheetHeader>
          {draft ? (
            <div className="grid gap-3 px-4 pb-4">
              <label className="grid gap-1 text-[12.5px] font-medium">
                Nom *
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="Ex. Boutique principale"
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-[13px] font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                Boutique *
                <select
                  value={draft.boutiqueId}
                  onChange={(e) => setDraft({ ...draft, boutiqueId: e.target.value })}
                  className={selectClass}
                >
                  {boutiques.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                      {b.isDefault ? ' (par défaut)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              {!draft.id ? (
                <fieldset className="grid gap-1.5">
                  <legend className="text-[12.5px] font-medium">Intégration *</legend>
                  {INTEGRATION_CHOICES.map((choice) => (
                    <label
                      key={choice.id}
                      className={cn(
                        'flex items-center gap-2.5 rounded-lg border px-3 py-2',
                        choice.soon
                          ? 'cursor-not-allowed border-dashed border-neutral-200 opacity-60 dark:border-white/10'
                          : 'cursor-pointer border-neutral-200 dark:border-white/10',
                        draft.integration === choice.id &&
                          !choice.soon &&
                          'border-primary bg-primary/5',
                      )}
                    >
                      <input
                        type="radio"
                        name="integration"
                        disabled={choice.soon}
                        checked={draft.integration === choice.id}
                        onChange={() => setDraft({ ...draft, integration: choice.id, connectionId: '' })}
                        className="accent-neutral-900"
                      />
                      <span
                        className={cn(
                          'inline-flex size-7 items-center justify-center overflow-hidden rounded-md border border-black/5 p-1 dark:border-white/10',
                          appLogoBg(choice.id),
                        )}
                      >
                        <img src={appLogoSrc(choice.id)} alt="" className="size-full object-contain" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-medium">
                          {INTEGRATION_LABEL[choice.id]}
                          {choice.soon ? (
                            <span className="ml-2 rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10.5px] font-medium text-neutral-500 dark:bg-white/[0.06]">
                              Bientôt
                            </span>
                          ) : null}
                        </span>
                        <span className="block text-[11.5px] text-neutral-400">{choice.hint}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              ) : (
                <p className="text-[12.5px] text-neutral-500">
                  Intégration : {INTEGRATION_LABEL[draft.integration] ?? draft.integration}
                </p>
              )}
              {draft.integration === 'shopify' || draft.integration === 'woocommerce' ? (
                <label className="grid gap-1 text-[12.5px] font-medium">
                  Connexion existante (optionnel)
                  <select
                    value={draft.connectionId}
                    onChange={(e) => setDraft({ ...draft, connectionId: e.target.value })}
                    className={selectClass}
                  >
                    <option value="">À connecter ensuite…</option>
                    {connections
                      .filter(
                        (conn) =>
                          !linkedConnectionIds.has(conn.id) || conn.id === draft.connectionId,
                      )
                      .map((conn) => (
                        <option key={conn.id} value={conn.id}>
                          {conn.name} ({conn.externalAccountId})
                        </option>
                      ))}
                  </select>
                  <span className="text-[11.5px] font-normal text-neutral-400">
                    Un canal = une connexion. Sans connexion existante, le flux de connexion
                    s’ouvrira après la création.
                  </span>
                </label>
              ) : null}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="h-9 rounded-lg border border-neutral-200 px-3 text-[13px] font-medium dark:border-white/10"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void save()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-white disabled:opacity-60"
                >
                  {saving ? <Loader2 className="size-4 animate-spin" /> : null}
                  Enregistrer
                </button>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
