import { useEffect, useState } from 'react'
import { Loader2, Plus, Store } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Dialog } from '@/components/ui/dialog'
import { DropdownMenuItem, RowActions, ROW_ACTIONS_COLUMN_CLASS } from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  createBoutique,
  deleteBoutique,
  fetchBoutiques,
  setDefaultBoutique,
  updateBoutique,
  type BoutiqueView,
} from '@/lib/sales-channels-api'
import { cn } from '@/lib/utils'
import {
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsToast,
  sx,
  useSettingsToast,
} from '@/pages/settings/settings-ui'
import { appDateLocale } from '@/lib/date-format'

type Draft = {
  id?: string
  name: string
  logo: string
  labelName: string
  senderPhone: string
  senderAddress: string
}

const EMPTY: Draft = { name: '', logo: '', labelName: '', senderPhone: '', senderAddress: '' }

export function SettingsBoutiquesPage() {
  const { token, user } = useAuth()
  const canManage = canManageApps(user)
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const [items, setItems] = useState<BoutiqueView[]>([])
  const [companyLabel, setCompanyLabel] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<BoutiqueView | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  async function load() {
    if (!token) return
    try {
      const res = await fetchBoutiques(token)
      setItems(res.items)
      setCompanyLabel(res.companySender.labelName)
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

  async function save() {
    if (!token || !draft || saving) return
    if (!draft.name.trim()) {
      showError('Le nom de la boutique est requis')
      return
    }
    setSaving(true)
    try {
      const body = {
        name: draft.name.trim(),
        logo: draft.logo.trim() || null,
        labelName: draft.labelName.trim() || null,
        senderPhone: draft.senderPhone.trim() || null,
        senderAddress: draft.senderAddress.trim() || null,
      }
      if (draft.id) await updateBoutique(token, draft.id, body)
      else await createBoutique(token, body)
      setDraft(null)
      showSuccess(draft.id ? 'Boutique modifiée' : 'Boutique créée')
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Enregistrement impossible')
    } finally {
      setSaving(false)
    }
  }

  async function makeDefault(b: BoutiqueView) {
    if (!token) return
    setBusyId(b.id)
    try {
      await setDefaultBoutique(token, b.id)
      showSuccess('Boutique par défaut mise à jour')
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Action impossible')
    } finally {
      setBusyId(null)
    }
  }

  async function remove() {
    if (!token || !pendingDelete) return
    setBusyId(pendingDelete.id)
    try {
      await deleteBoutique(token, pendingDelete.id)
      setPendingDelete(null)
      showSuccess('Boutique supprimée')
      await load()
    } catch (e) {
      // Le backend explique le blocage (canaux / commandes rattachés).
      showError(e instanceof Error ? e.message : 'Suppression impossible')
      setPendingDelete(null)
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

  return (
    <div>
      {!canManage ? <SettingsReadonlyBanner /> : null}
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-[13px] text-neutral-500 dark:text-neutral-400">
          Une boutique = une marque. Elle regroupe vos canaux de vente et porte le nom et
          l’adresse expéditeur imprimés sur les bordereaux.
        </p>
        <button
          type="button"
          onClick={() => setDraft(EMPTY)}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-white hover:opacity-90"
        >
          <Plus className="size-4" /> Nouvelle boutique
        </button>
      </div>

      <div className={cn(sx.card, 'overflow-hidden p-0')}>
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-[11.5px] uppercase tracking-wide text-neutral-400 dark:border-white/10">
              <th className="px-4 py-2.5 font-medium">Boutique</th>
              <th className="px-3 py-2.5 font-medium">Nom sur le bordereau</th>
              <th className="px-3 py-2.5 font-medium">Canaux</th>
              <th className="px-3 py-2.5 font-medium">Commandes</th>
              <th className="px-3 py-2.5 font-medium">Créée</th>
              <th className={ROW_ACTIONS_COLUMN_CLASS}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((b) => (
              <tr key={b.id} className="border-b border-neutral-100 last:border-0 dark:border-white/5">
                <td className="px-4 py-3">
                  <span className="flex items-center gap-2.5">
                    {b.logo ? (
                      <img src={b.logo} alt="" className="size-8 rounded-lg border border-black/5 object-contain dark:border-white/10" />
                    ) : (
                      <span className="inline-flex size-8 items-center justify-center rounded-lg bg-neutral-100 text-neutral-500 dark:bg-white/[0.06]">
                        <Store className="size-4" />
                      </span>
                    )}
                    <span className="font-medium text-neutral-900 dark:text-neutral-50">{b.name}</span>
                    {b.isDefault ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                        Par défaut
                      </span>
                    ) : null}
                  </span>
                </td>
                <td className="px-3 py-3 text-neutral-600 dark:text-neutral-300">
                  {b.labelName || (
                    <span className="text-neutral-400">{companyLabel ?? 'Entreprise'} (Entreprise)</span>
                  )}
                </td>
                <td className="px-3 py-3 text-neutral-600 dark:text-neutral-300">{b.channelsCount}</td>
                <td className="px-3 py-3 text-neutral-600 dark:text-neutral-300">{b.ordersCount}</td>
                <td className="px-3 py-3 text-neutral-500">
                  {new Date(b.createdAt).toLocaleDateString(appDateLocale('fr'))}
                </td>
                <td className={ROW_ACTIONS_COLUMN_CLASS}>
                  <RowActions label={`Actions pour ${b.name}`} disabled={busyId === b.id}>
                    <DropdownMenuItem
                      onSelect={() =>
                        setDraft({
                          id: b.id,
                          name: b.name,
                          logo: b.logo ?? '',
                          labelName: b.labelName ?? '',
                          senderPhone: b.senderPhone ?? '',
                          senderAddress: b.senderAddress ?? '',
                        })
                      }
                    >
                      Modifier
                    </DropdownMenuItem>
                    {!b.isDefault ? (
                      <DropdownMenuItem onSelect={() => void makeDefault(b)}>
                        Définir par défaut
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem variant="destructive" onSelect={() => setPendingDelete(b)}>
                      Supprimer
                    </DropdownMenuItem>
                  </RowActions>
                </td>
              </tr>
            ))}
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-neutral-400">
                  Aucune boutique pour le moment.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <Sheet open={draft !== null} onOpenChange={(open) => !open && setDraft(null)}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{draft?.id ? 'Modifier la boutique' : 'Nouvelle boutique'}</SheetTitle>
            <SheetDescription>
              Le nom de bordereau et les coordonnées expéditeur remplacent ceux de l’Entreprise
              pour les commandes de cette boutique.
            </SheetDescription>
          </SheetHeader>
          {draft ? (
            <div className="grid gap-3 px-4 pb-4">
              <label className="grid gap-1 text-[12.5px] font-medium">
                Nom *
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="Ex. Vea Cosmetics"
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-[13px] font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                Logo (URL)
                <input
                  value={draft.logo}
                  onChange={(e) => setDraft({ ...draft, logo: e.target.value })}
                  placeholder="https://…"
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-[13px] font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                Nom affiché sur le bordereau
                <input
                  value={draft.labelName}
                  onChange={(e) => setDraft({ ...draft, labelName: e.target.value })}
                  placeholder={companyLabel ?? 'Nom commercial de l’Entreprise'}
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-[13px] font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
                <span className="text-[11.5px] font-normal text-neutral-400">
                  Vide = le nom commercial de l’Entreprise.
                </span>
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                Téléphone expéditeur
                <input
                  value={draft.senderPhone}
                  onChange={(e) => setDraft({ ...draft, senderPhone: e.target.value })}
                  placeholder="Optionnel — sinon celui de l’Entreprise"
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-[13px] font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                Adresse expéditeur
                <input
                  value={draft.senderAddress}
                  onChange={(e) => setDraft({ ...draft, senderAddress: e.target.value })}
                  placeholder="Optionnel — sinon celle de l’Entreprise"
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-[13px] font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
              </label>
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

      <Dialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <SettingsModalContent>
          <SettingsModalHeader
            title="Supprimer cette boutique ?"
            description={`« ${pendingDelete?.name ?? ''} » sera supprimée. Impossible si des canaux ou des commandes y sont rattachés.`}
          />
          <SettingsModalBody>
            <p className="text-[13px] text-neutral-500">
              Si la suppression est bloquée, le message affiché expliquera pourquoi.
            </p>
          </SettingsModalBody>
          <SettingsModalFooter>
            <button
              type="button"
              onClick={() => setPendingDelete(null)}
              className="h-9 rounded-lg border border-neutral-200 px-3 text-[13px] font-medium dark:border-white/10"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void remove()}
              className="h-9 rounded-lg bg-red-600 px-3 text-[13px] font-medium text-white disabled:opacity-60"
            >
              Supprimer
            </button>
          </SettingsModalFooter>
        </SettingsModalContent>
      </Dialog>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
