import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, Plus, Trash2 } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  RowActions,
  ROW_ACTIONS_COLUMN_CLASS,
} from '@/components/ui/dropdown-menu'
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
  deleteChannel,
  fetchBoutiques,
  fetchChannels,
  restoreChannel,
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
import { appDateLocale } from '@/lib/date-format'

// Le canal « Manuel » est le canal système du tenant : il existe toujours
// déjà et n’apparaît donc pas parmi les intégrations créables.
const INTEGRATION_CHOICES: Array<{ id: string; hint: string; soon?: boolean }> = [
  { id: 'shopify', hint: 'Boutique Shopify connectée (1 canal = 1 connexion)' },
  { id: 'woocommerce', hint: 'Site WooCommerce (clés API)' },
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

function StatePill({
  state,
  onClick,
}: {
  state: ChannelConnectionState
  onClick?: () => void
}) {
  const classes = cn(
    'rounded-full px-2 py-0.5 text-[11px] font-medium',
    state === 'connected' && 'bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300',
    state === 'action_required' && 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
    state === 'pending' && 'bg-neutral-100 text-neutral-600 dark:bg-white/[0.06] dark:text-neutral-300',
    (state === 'soon' || state === 'none') && 'bg-neutral-100 text-neutral-500 dark:bg-white/[0.06] dark:text-neutral-400',
    onClick && 'cursor-pointer transition hover:underline',
  )
  if (!onClick) return <span className={classes}>{CONNECTION_STATE_LABEL[state]}</span>
  return (
    <button
      type="button"
      onClick={onClick}
      title="Ouvrir la page de connexion"
      className={classes}
    >
      {CONNECTION_STATE_LABEL[state]}
    </button>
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
  const [showArchived, setShowArchived] = useState(false)
  const [archivedItems, setArchivedItems] = useState<SalesChannelView[]>([])
  const [deleteState, setDeleteState] = useState<{
    channel: SalesChannelView
    mode: 'archive' | 'transfer'
    targetId: string
    ack: boolean
    newDefaultId: string
    busy: boolean
  } | null>(null)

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

  async function loadArchived() {
    if (!token) return
    try {
      const res = await fetchChannels(token, true)
      setArchivedItems(res.items)
    } catch {
      setArchivedItems([])
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  useEffect(() => {
    if (showArchived) void loadArchived()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showArchived])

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
  const visibleItems = showArchived ? archivedItems : items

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
        // Shopify / WooCommerce sans connexion : ouvrir la page de
        // connexion dans Réglages → Intégrations.
        if (
          (draft.integration === 'shopify' || draft.integration === 'woocommerce') &&
          !draft.connectionId
        ) {
          navigate(`/app/settings/integrations/p/${draft.integration}`)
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

  async function restore(c: SalesChannelView) {
    if (!token) return
    setBusyId(c.id)
    try {
      await restoreChannel(token, c.id)
      showSuccess('Canal restauré')
      await Promise.all([load(), loadArchived()])
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Action impossible')
    } finally {
      setBusyId(null)
    }
  }

  async function toggleHiddenFromFilters(c: SalesChannelView) {
    if (!token) return
    setBusyId(c.id)
    try {
      await updateChannel(token, c.id, { hiddenFromFilters: !c.hiddenFromFilters })
      showSuccess(c.hiddenFromFilters ? 'Canal réaffiché dans les filtres' : 'Canal masqué des filtres')
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Action impossible')
    } finally {
      setBusyId(null)
    }
  }

  function openDelete(c: SalesChannelView) {
    const others = items.filter((x) => x.id !== c.id)
    const sameBoutique = others.find((x) => x.boutique.id === c.boutique.id)
    setDeleteState({
      channel: c,
      mode: 'archive',
      targetId: (sameBoutique ?? others[0])?.id ?? '',
      ack: false,
      newDefaultId: others.find((x) => x.active)?.id ?? others[0]?.id ?? '',
      busy: false,
    })
  }

  async function confirmDelete() {
    if (!token || !deleteState || deleteState.busy) return
    const { channel, mode, targetId, ack } = deleteState
    setDeleteState({ ...deleteState, busy: true })
    try {
      const res = await deleteChannel(token, channel.id, {
        mode: channel.ordersCount > 0 ? mode : 'delete',
        ...(mode === 'transfer' && channel.ordersCount > 0
          ? { targetChannelId: targetId }
          : {}),
        acknowledgeDisconnect: ack,
      })
      showSuccess(
        res.action === 'archived'
          ? 'Canal archivé'
          : res.action === 'transferred'
            ? `${res.movedCount ?? 0} commande(s) transférée(s), canal supprimé`
            : 'Canal supprimé',
      )
      setDeleteState(null)
      await Promise.all([load(), loadArchived()])
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Action impossible')
      setDeleteState((s) => (s ? { ...s, busy: false } : s))
    }
  }

  async function changeDefaultThenContinue() {
    if (!token || !deleteState || !deleteState.newDefaultId) return
    setDeleteState({ ...deleteState, busy: true })
    try {
      await setDefaultChannel(token, deleteState.newDefaultId)
      await load()
      setDeleteState((s) =>
        s ? { ...s, channel: { ...s.channel, isDefault: false }, busy: false } : s,
      )
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Action impossible')
      setDeleteState((s) => (s ? { ...s, busy: false } : s))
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
        <div className="flex items-center gap-3">
          <div
            role="tablist"
            aria-label="Filtre des canaux"
            className="inline-flex rounded-lg border border-neutral-200 p-0.5 dark:border-white/10"
          >
            {(
              [
                { id: false, label: 'Canaux' },
                { id: true, label: 'Archivés' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.label}
                type="button"
                role="tab"
                aria-selected={showArchived === tab.id}
                onClick={() => setShowArchived(tab.id)}
                className={cn(
                  'h-7 rounded-md px-2.5 text-[12.5px] font-medium transition-colors',
                  showArchived === tab.id
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                    : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100',
                )}
              >
                {tab.label}
                {tab.id && archivedItems.length > 0 ? ` (${archivedItems.length})` : ''}
              </button>
            ))}
          </div>
          <p className="hidden text-[13px] text-neutral-500 lg:block dark:text-neutral-400">
            Un canal = une source de commandes.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            setDraft({
              name: '',
              boutiqueId: boutiques.find((b) => b.isDefault)?.id ?? boutiques[0]?.id ?? '',
              integration: 'shopify',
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
            {visibleItems.map((c) => (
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
                    {c.archivedAt ? (
                      <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500 dark:bg-white/[0.06] dark:text-neutral-400">
                        Archivé
                      </span>
                    ) : null}
                    {c.isDefault ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                        Par défaut
                      </span>
                    ) : null}
                    {c.isSystem ? (
                      <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
                        Système
                      </span>
                    ) : null}
                    {c.hiddenFromFilters ? (
                      <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500 dark:bg-white/[0.06] dark:text-neutral-400">
                        Masqué des filtres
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
                    <StatePill
                      state={c.connectionState}
                      onClick={
                        c.integration === 'shopify' || c.integration === 'woocommerce'
                          ? () => navigate(`/app/settings/integrations/p/${c.integration}`)
                          : undefined
                      }
                    />
                  </span>
                </td>
                <td className="px-3 py-3 text-neutral-600 dark:text-neutral-300">{c.ordersCount}</td>
                <td className="px-3 py-3 text-neutral-500">
                  {c.lastOrderAt ? new Date(c.lastOrderAt).toLocaleDateString(appDateLocale('fr')) : '—'}
                </td>
                <td className="px-3 py-3">
                  {c.archivedAt ? (
                    <span className="text-neutral-400">—</span>
                  ) : (
                    <Switch
                      size="sm"
                      checked={c.active}
                      disabled={busyId === c.id}
                      onCheckedChange={(checked) => void toggleActive(c, checked)}
                      aria-label={`Activer ${c.name}`}
                    />
                  )}
                </td>
                <td className={ROW_ACTIONS_COLUMN_CLASS}>
                  <RowActions label={`Actions pour ${c.name}`} disabled={busyId === c.id}>
                    {c.integration === 'shopify' || c.integration === 'woocommerce' ? (
                      <>
                        <DropdownMenuItem
                          onSelect={() => navigate(`/app/settings/integrations/p/${c.integration}`)}
                        >
                          Gérer la connexion
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => navigate(`/app/settings/canaux/canaux-vente/${c.id}`)}
                        >
                          Page du canal
                        </DropdownMenuItem>
                      </>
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
                    {!c.isDefault && !c.archivedAt ? (
                      <DropdownMenuItem onSelect={() => void makeDefault(c)}>
                        Définir par défaut
                      </DropdownMenuItem>
                    ) : null}
                    {c.archivedAt ? (
                      <DropdownMenuItem onSelect={() => void restore(c)}>
                        Restaurer
                      </DropdownMenuItem>
                    ) : null}
                    {c.isSystem && !c.archivedAt ? (
                      <DropdownMenuItem onSelect={() => void toggleHiddenFromFilters(c)}>
                        {c.hiddenFromFilters
                          ? 'Afficher dans les filtres'
                          : 'Masquer des filtres'}
                      </DropdownMenuItem>
                    ) : null}
                    {c.isSystem ? null : (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => openDelete(c)}>
                          Supprimer
                        </DropdownMenuItem>
                      </>
                    )}
                  </RowActions>
                </td>
              </tr>
            ))}
            {visibleItems.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-neutral-400">
                  {showArchived ? 'Aucun canal archivé.' : 'Aucun canal pour le moment.'}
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
                  <button
                    type="button"
                    onClick={() => navigate('/app/settings/integrations')}
                    className="justify-self-start text-[12px] font-medium text-primary underline-offset-2 hover:underline"
                  >
                    Connecter un nouveau compte depuis le catalogue des intégrations →
                  </button>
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

      <Dialog
        open={deleteState !== null}
        onOpenChange={(open) => {
          if (!open && !deleteState?.busy) setDeleteState(null)
        }}
      >
        {deleteState ? (
          <DialogContent className="gap-0 p-0 sm:max-w-[520px]">
            <DialogHeader className="border-b border-neutral-100 px-5 py-4 dark:border-white/[0.06]">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400">
                  <Trash2 className="size-4" />
                </span>
                <div className="min-w-0 space-y-1">
                  <DialogTitle className="text-[16px]">
                    Supprimer le canal « {deleteState.channel.name} »
                  </DialogTitle>
                  <DialogDescription className="text-[12.5px] leading-relaxed">
                    {deleteState.channel.isDefault
                      ? 'Ce canal est le canal par défaut.'
                      : deleteState.channel.ordersCount > 0
                        ? `${deleteState.channel.ordersCount} commande(s) sont rattachées à ce canal : l’historique doit rester attribué, la suppression définitive est impossible.`
                        : 'Ce canal n’a aucune commande : il peut être supprimé définitivement.'}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="space-y-3 px-5 py-4">
              {deleteState.channel.isDefault ? (
                <>
                  <p className="text-[13px] leading-relaxed text-neutral-600 dark:text-neutral-300">
                    Définissez un autre canal par défaut d’abord, puis vous pourrez supprimer
                    celui-ci.
                  </p>
                  <label className="grid gap-1.5 text-[12.5px] font-medium">
                    Nouveau canal par défaut
                    <select
                      aria-label="Nouveau canal par défaut"
                      className={selectClass}
                      value={deleteState.newDefaultId}
                      onChange={(e) =>
                        setDeleteState({ ...deleteState, newDefaultId: e.target.value })
                      }
                    >
                      {items
                        .filter((x) => x.id !== deleteState.channel.id && !x.archivedAt)
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name} — {x.boutique.name}
                          </option>
                        ))}
                    </select>
                  </label>
                </>
              ) : (
                <>
                  {deleteState.channel.ordersCount === 0 && !deleteState.channel.connection ? (
                    <p className="text-[13px] leading-relaxed text-neutral-600 dark:text-neutral-300">
                      « {deleteState.channel.name} » (
                      {INTEGRATION_LABEL[deleteState.channel.integration] ??
                        deleteState.channel.integration}
                      , boutique {deleteState.channel.boutique.name}) sera retiré
                      définitivement de vos canaux. Les demandes de connexion en attente liées
                      à ce canal seront annulées.
                    </p>
                  ) : null}

                  {deleteState.channel.ordersCount > 0 ? (
                    <fieldset className="grid gap-2">
                      <label
                        className={cn(
                          'flex cursor-pointer gap-2.5 rounded-xl border px-3.5 py-3 transition-colors',
                          deleteState.mode === 'archive'
                            ? 'border-primary bg-primary/5'
                            : 'border-neutral-200 hover:border-neutral-300 dark:border-white/10 dark:hover:border-white/20',
                        )}
                      >
                        <input
                          type="radio"
                          name="delete-mode"
                          checked={deleteState.mode === 'archive'}
                          onChange={() => setDeleteState({ ...deleteState, mode: 'archive' })}
                          className="mt-0.5 accent-neutral-900"
                        />
                        <span>
                          <span className="block text-[13px] font-medium">
                            Archiver le canal
                            <span className="ml-1.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                              Recommandé
                            </span>
                          </span>
                          <span className="mt-0.5 block text-[12px] leading-relaxed text-neutral-500">
                            Masqué des listes et filtres, commandes conservées avec leur
                            canal, connexion déconnectée. Restaurable depuis l’onglet Archivés.
                          </span>
                        </span>
                      </label>
                      <label
                        className={cn(
                          'flex cursor-pointer gap-2.5 rounded-xl border px-3.5 py-3 transition-colors',
                          deleteState.mode === 'transfer'
                            ? 'border-primary bg-primary/5'
                            : 'border-neutral-200 hover:border-neutral-300 dark:border-white/10 dark:hover:border-white/20',
                        )}
                      >
                        <input
                          type="radio"
                          name="delete-mode"
                          checked={deleteState.mode === 'transfer'}
                          onChange={() => setDeleteState({ ...deleteState, mode: 'transfer' })}
                          className="mt-0.5 accent-neutral-900"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-medium">
                            Transférer les commandes vers un autre canal puis supprimer
                          </span>
                          <span className="mt-0.5 block text-[12px] leading-relaxed text-neutral-500">
                            Les commandes adoptent le canal (et la boutique) choisis, puis ce
                            canal est supprimé.
                          </span>
                          {deleteState.mode === 'transfer' ? (
                            <select
                              aria-label="Canal qui recevra les commandes"
                              className={cn(selectClass, 'mt-2.5')}
                              value={deleteState.targetId}
                              onChange={(e) =>
                                setDeleteState({ ...deleteState, targetId: e.target.value })
                              }
                            >
                              {items
                                .filter((x) => x.id !== deleteState.channel.id && !x.archivedAt)
                                .sort(
                                  (a, b) =>
                                    Number(b.boutique.id === deleteState.channel.boutique.id) -
                                    Number(a.boutique.id === deleteState.channel.boutique.id),
                                )
                                .map((x) => (
                                  <option key={x.id} value={x.id}>
                                    {x.name} — {x.boutique.name}
                                    {x.boutique.id === deleteState.channel.boutique.id
                                      ? ' (même boutique)'
                                      : ''}
                                  </option>
                                ))}
                            </select>
                          ) : null}
                        </span>
                      </label>
                    </fieldset>
                  ) : null}

                  {deleteState.channel.connection ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 dark:border-amber-500/20 dark:bg-amber-500/10">
                      <p className="text-[12.5px] leading-relaxed text-amber-900 dark:text-amber-200">
                        La boutique{' '}
                        <strong>{deleteState.channel.connection.externalAccountId}</strong>{' '}
                        sera aussi déconnectée : le jeton d’accès sera révoqué et les webhooks
                        supprimés chez{' '}
                        {INTEGRATION_LABEL[deleteState.channel.integration]}.
                      </p>
                      <label className="mt-2 flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-amber-900 dark:text-amber-200">
                        <input
                          type="checkbox"
                          checked={deleteState.ack}
                          onChange={(e) =>
                            setDeleteState({ ...deleteState, ack: e.target.checked })
                          }
                          className="accent-neutral-900"
                        />
                        Je comprends
                      </label>
                    </div>
                  ) : null}
                </>
              )}
            </div>

            <DialogFooter className="border-t border-neutral-100 px-5 py-3.5 dark:border-white/[0.06]">
              <button
                type="button"
                disabled={deleteState.busy}
                onClick={() => setDeleteState(null)}
                className="h-9 rounded-lg border border-neutral-200 px-3.5 text-[13px] font-medium transition-colors hover:bg-neutral-50 dark:border-white/10 dark:hover:bg-white/[0.04]"
              >
                Annuler
              </button>
              {deleteState.channel.isDefault ? (
                <button
                  type="button"
                  disabled={deleteState.busy || !deleteState.newDefaultId}
                  onClick={() => void changeDefaultThenContinue()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[13px] font-medium text-white disabled:opacity-60"
                >
                  {deleteState.busy ? <Loader2 className="size-4 animate-spin" /> : null}
                  Définir par défaut et continuer
                </button>
              ) : (
                <button
                  type="button"
                  disabled={
                    deleteState.busy ||
                    (Boolean(deleteState.channel.connection) && !deleteState.ack) ||
                    (deleteState.channel.ordersCount > 0 &&
                      deleteState.mode === 'transfer' &&
                      !deleteState.targetId)
                  }
                  onClick={() => void confirmDelete()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                >
                  {deleteState.busy ? <Loader2 className="size-4 animate-spin" /> : null}
                  {deleteState.channel.ordersCount === 0
                    ? 'Supprimer définitivement'
                    : deleteState.mode === 'archive'
                      ? 'Archiver le canal'
                      : 'Transférer puis supprimer'}
                </button>
              )}
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
