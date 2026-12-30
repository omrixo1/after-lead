import { useEffect, useMemo, useState } from 'react'
import { Store } from 'lucide-react'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { LogoImg } from '@/components/layout/logo-mark'
import { Dialog } from '@/components/ui/dialog'
import { DropdownMenuItem, RowActions, ROW_ACTIONS_COLUMN_CLASS } from '@/components/ui/dropdown-menu'
import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import {
  createBoutique,
  deleteBoutique,
  fetchBoutiques,
  setDefaultBoutique,
  updateBoutique,
  type BoutiqueConfirmationBy,
  type BoutiqueView,
} from '@/lib/sales-channels-api'
import { fetchCarrierAccounts, type CarrierAccount } from '@/lib/shipping-api'
import {
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
  SettingsAddButton,
  SettingsEmptyList,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  sx,
  useSettingsToast,
} from '@/pages/settings/settings-ui'
import { currentAppDateLocale } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'

type Draft = {
  id?: string
  name: string
  logo: string
  labelName: string
  senderPhone: string
  senderAddress: string
  senderMf: string
  confirmationBy: BoutiqueConfirmationBy
  color: string
  defaultCarrierAccountId: string
  shippingFeeOverride: string
  /** '' = workspace default, 'yes' / 'no' = this store overrides it. */
  packageOpenDefault: '' | 'yes' | 'no'
  confirmationScript: string
}

const EMPTY: Draft = {
  name: '',
  logo: '',
  labelName: '',
  senderPhone: '',
  senderAddress: '',
  senderMf: '',
  confirmationBy: 'AFTER_LEAD',
  color: '',
  defaultCarrierAccountId: '',
  shippingFeeOverride: '',
  packageOpenDefault: '',
  confirmationScript: '',
}

export function SettingsBoutiquesPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const canManage = hasUiPermission('settings.brands')
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const [items, setItems] = useState<BoutiqueView[]>([])
  const [companyLabel, setCompanyLabel] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<BoutiqueView | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [carriers, setCarriers] = useState<CarrierAccount[]>([])

  useEffect(() => {
    if (!token) return
    void fetchCarrierAccounts(token)
      .then((res) => setCarriers(res.items.filter((c) => c.active)))
      .catch(() => setCarriers([]))
  }, [token])

  async function load() {
    if (!token) return
    try {
      const res = await fetchBoutiques(token)
      setItems(res.items)
      setCompanyLabel(res.companySender.labelName)
    } catch (e) {
      showError(e instanceof Error ? e.message : t('channelsUi.shops.loadError'))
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
      showError(t('channelsUi.shops.nameRequired'))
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
        senderMf: draft.senderMf.trim() || null,
        confirmationBy: draft.confirmationBy,
        color: draft.color.trim() || null,
        defaultCarrierAccountId: draft.defaultCarrierAccountId || null,
        shippingFeeOverride: draft.shippingFeeOverride.trim() === '' ? null : Number(draft.shippingFeeOverride),
        packageOpenDefault: draft.packageOpenDefault === '' ? null : draft.packageOpenDefault === 'yes',
        confirmationScript: draft.confirmationScript.trim() || null,
      }
      if (draft.id) await updateBoutique(token, draft.id, body)
      else await createBoutique(token, body)
      setDraft(null)
      showSuccess(draft.id ? t('channelsUi.shops.updated') : t('channelsUi.shops.created'))
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('channelsUi.shops.saveError'))
    } finally {
      setSaving(false)
    }
  }

  async function makeDefault(b: BoutiqueView) {
    if (!token) return
    setBusyId(b.id)
    try {
      await setDefaultBoutique(token, b.id)
      showSuccess(t('channelsUi.shops.defaultUpdated'))
      await load()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('channelsUi.shops.actionError'))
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
      showSuccess(t('channelsUi.shops.deleted'))
      await load()
    } catch (e) {
      // Le backend explique le blocage (canaux / commandes rattachés).
      showError(e instanceof Error ? e.message : t('channelsUi.shops.deleteError'))
      setPendingDelete(null)
    } finally {
      setBusyId(null)
    }
  }

  const columns = useMemo((): Array<DataTableColumn<BoutiqueView>> => {
    const cols: Array<DataTableColumn<BoutiqueView>> = [
      {
        id: 'shop',
        header: t('channelsUi.shops.col.shop'),
        primary: true,
        sortValue: (b) => b.name,
        secondary: false,
        cell: (b) => (
          <span className="flex items-center gap-2.5">
            <LogoImg
              src={b.logo}
              className="size-8 rounded-lg border border-black/5 object-contain dark:border-white/10"
              fallback={
                <span className="inline-flex size-8 items-center justify-center rounded-lg bg-neutral-100 text-neutral-500 dark:bg-white/[0.06]">
                  <Store className="size-4" />
                </span>
              }
            />
            <span className="font-medium text-neutral-900 dark:text-neutral-50">{b.name}</span>
            {b.isDefault ? (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-body-xs text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                {t('channelsUi.shops.default')}
              </span>
            ) : null}
          </span>
        ),
      },
      {
        id: 'labelName',
        header: t('channelsUi.shops.col.labelName'),
        sortValue: (b) => b.labelName ?? '',
        cell: (b) =>
          b.labelName || (
            <span className="text-neutral-400">
              {t('channelsUi.shops.companySuffix', {
                name: companyLabel ?? t('channelsUi.shops.companyFallback'),
              })}
            </span>
          ),
      },
      {
        id: 'channels',
        header: t('channelsUi.shops.col.channels'),
        align: 'end',
        sortValue: (b) => b.channelsCount,
        cell: (b) => b.channelsCount,
      },
      {
        id: 'orders',
        header: t('channelsUi.shops.col.orders'),
        align: 'end',
        sortValue: (b) => b.ordersCount,
        cell: (b) => b.ordersCount,
      },
      {
        id: 'created',
        header: t('channelsUi.shops.col.created'),
        secondary: true,
        sortValue: (b) => b.createdAt,
        cell: (b) => new Date(b.createdAt).toLocaleDateString(currentAppDateLocale()),
      },
      {
        id: 'actions',
        header: t('channelsUi.shops.col.actions'),
        secondary: false,
        className: ROW_ACTIONS_COLUMN_CLASS,
        cell: (b) => (
          <span onClick={(e) => e.stopPropagation()}>
            <RowActions label={t('channelsUi.shops.rowActions', { name: b.name })} disabled={busyId === b.id}>
              <DropdownMenuItem
                onSelect={() =>
                  setDraft({
                    id: b.id,
                    name: b.name,
                    logo: b.logo ?? '',
                    labelName: b.labelName ?? '',
                    senderPhone: b.senderPhone ?? '',
                    senderAddress: b.senderAddress ?? '',
                    senderMf: b.senderMf ?? '',
                    confirmationBy: b.confirmationBy ?? 'AFTER_LEAD',
                    color: b.color ?? '',
                    defaultCarrierAccountId: b.defaultCarrierAccountId ?? '',
                    shippingFeeOverride:
                      b.shippingFeeOverride == null ? '' : String(b.shippingFeeOverride),
                    packageOpenDefault:
                      b.packageOpenDefault == null ? '' : b.packageOpenDefault ? 'yes' : 'no',
                    confirmationScript: b.confirmationScript ?? '',
                  })
                }
              >
                {t('common.edit')}
              </DropdownMenuItem>
              {!b.isDefault ? (
                <DropdownMenuItem onSelect={() => void makeDefault(b)}>
                  {t('channelsUi.shops.setDefault')}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem variant="destructive" onSelect={() => setPendingDelete(b)}>
                {t('common.delete')}
              </DropdownMenuItem>
            </RowActions>
          </span>
        ),
      },
    ]
    return cols
  }, [t, companyLabel, busyId])

  if (loading) return <SettingsPageSkeleton withHeader={false} />
  if (!canManage) {
    return (
      <div className={sx.card}>
        <p className="text-[13.5px] text-neutral-600 dark:text-neutral-300">
          {t('channelsUi.shops.ownerOnly')}
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col">
      {!canManage ? <SettingsReadonlyBanner /> : null}
      <SettingsSection span="2" title={t('channelsUi.tab.shops')} tip={t('channelsUi.shops.intro')}>
        {items.length === 0 ? (
          <SettingsEmptyList
            action={<SettingsAddButton onClick={() => setDraft(EMPTY)}>{t('channelsUi.shops.new')}</SettingsAddButton>}
          >
            {t('channelsUi.shops.empty')}
          </SettingsEmptyList>
        ) : (
          <>
            <div>
              <SettingsAddButton onClick={() => setDraft(EMPTY)}>{t('channelsUi.shops.new')}</SettingsAddButton>
            </div>
            <DataTable
              rows={items}
              columns={columns}
              rowKey={(b) => b.id}
              emptyHint={t('channelsUi.shops.empty')}
              aria-label={t('channelsUi.shops.col.shop')}
            />
          </>
        )}
      </SettingsSection>

      <Sheet open={draft !== null} onOpenChange={(open) => !open && setDraft(null)}>
        <SheetContent side="right" showCloseButton={false} className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
          <ModalHeader
            title={draft?.id ? t('channelsUi.shops.editTitle') : t('channelsUi.shops.new')}
            description={t('channelsUi.shops.sheetDesc')}
            onClose={() => setDraft(null)}
          />
          {draft ? (
            <ModalBody className="grid gap-3">
              <label className="grid gap-1 text-[12.5px] font-medium">
                {t('channelsUi.shops.nameLabel')}
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={t('channelsUi.shops.namePh')}
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-body-md font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                {t('channelsUi.shops.logoLabel')}
                <input
                  value={draft.logo}
                  onChange={(e) => setDraft({ ...draft, logo: e.target.value })}
                  placeholder="https://…"
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-body-md font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                {t('channelsUi.shops.labelNameLabel')}
                <input
                  value={draft.labelName}
                  onChange={(e) => setDraft({ ...draft, labelName: e.target.value })}
                  placeholder={companyLabel ?? t('channelsUi.shops.labelNamePh')}
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-body-md font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
                <span className="text-[11.5px] font-normal text-neutral-400">
                  {t('channelsUi.shops.labelNameHelp')}
                </span>
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                {t('channelsUi.shops.senderPhone')}
                <input
                  value={draft.senderPhone}
                  onChange={(e) => setDraft({ ...draft, senderPhone: e.target.value })}
                  placeholder={t('channelsUi.shops.senderPhonePh')}
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-body-md font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                {t('channelsUi.shops.senderAddress')}
                <input
                  value={draft.senderAddress}
                  onChange={(e) => setDraft({ ...draft, senderAddress: e.target.value })}
                  placeholder={t('channelsUi.shops.senderAddressPh')}
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-body-md font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                {t('channelsUi.shops.senderMf')}
                <input
                  value={draft.senderMf}
                  onChange={(e) => setDraft({ ...draft, senderMf: e.target.value })}
                  placeholder={t('channelsUi.shops.senderMfPh')}
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-body-md font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                {t('channelsUi.shops.confirmationBy')}
                <select
                  value={draft.confirmationBy}
                  onChange={(e) =>
                    setDraft({ ...draft, confirmationBy: e.target.value as BoutiqueConfirmationBy })
                  }
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-body-md font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <option value="AFTER_LEAD">{t('channelsUi.shops.confirmationAfterLead')}</option>
                  <option value="PROVIDER">{t('channelsUi.shops.confirmationProvider')}</option>
                </select>
                <span className="text-[11.5px] font-normal text-neutral-400">
                  {t('channelsUi.shops.confirmationByHelp')}
                </span>
              </label>
              <div className="mt-1 border-t border-neutral-100 pt-3 text-th uppercase tracking-wide text-neutral-400 dark:border-white/10">
                {t('channelsUi.shops.perStoreTitle')}
              </div>
              <label className="grid gap-1 text-[12.5px] font-medium">
                {t('channelsUi.shops.color')}
                <span className="flex items-center gap-2">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(draft.color) ? draft.color : '#64748b'}
                    onChange={(e) => setDraft({ ...draft, color: e.target.value })}
                    className="h-9 w-12 cursor-pointer rounded-lg border border-neutral-200 bg-transparent p-1 dark:border-white/10"
                    aria-label={t('channelsUi.shops.color')}
                  />
                  {draft.color ? (
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, color: '' })}
                      className="text-body-sm font-normal text-neutral-500 underline"
                    >
                      {t('channelsUi.shops.colorClear')}
                    </button>
                  ) : (
                    <span className="text-button text-neutral-400">{t('channelsUi.shops.colorAuto')}</span>
                  )}
                </span>
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                {t('channelsUi.shops.defaultCarrier')}
                <select
                  value={draft.defaultCarrierAccountId}
                  onChange={(e) => setDraft({ ...draft, defaultCarrierAccountId: e.target.value })}
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-body-md font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <option value="">{t('channelsUi.shops.defaultCarrierNone')}</option>
                  {carriers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <span className="text-[11.5px] font-normal text-neutral-400">
                  {t('channelsUi.shops.defaultCarrierHelp')}
                </span>
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                {t('channelsUi.shops.feeOverride')}
                <input
                  type="number"
                  min={0}
                  step="0.001"
                  inputMode="decimal"
                  value={draft.shippingFeeOverride}
                  onChange={(e) => setDraft({ ...draft, shippingFeeOverride: e.target.value })}
                  placeholder={t('channelsUi.shops.feeOverridePh')}
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-body-md font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
                <span className="text-[11.5px] font-normal text-neutral-400">
                  {t('channelsUi.shops.feeOverrideHelp')}
                </span>
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                {t('channelsUi.shops.packageOpen')}
                <select
                  value={draft.packageOpenDefault}
                  onChange={(e) =>
                    setDraft({ ...draft, packageOpenDefault: e.target.value as Draft['packageOpenDefault'] })
                  }
                  className="h-9 rounded-lg border border-neutral-200 px-2.5 text-body-md font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <option value="">{t('channelsUi.shops.packageOpenInherit')}</option>
                  <option value="yes">{t('channelsUi.shops.packageOpenYes')}</option>
                  <option value="no">{t('channelsUi.shops.packageOpenNo')}</option>
                </select>
              </label>
              <label className="grid gap-1 text-[12.5px] font-medium">
                {t('channelsUi.shops.script')}
                <textarea
                  value={draft.confirmationScript}
                  onChange={(e) => setDraft({ ...draft, confirmationScript: e.target.value })}
                  rows={4}
                  maxLength={4000}
                  placeholder={t('channelsUi.shops.scriptPh')}
                  dir="auto"
                  className="rounded-lg border border-neutral-200 px-2.5 py-2 text-body-md font-normal outline-none dark:border-white/10 dark:bg-white/[0.04]"
                />
                <span className="text-[11.5px] font-normal text-neutral-400">{t('channelsUi.shops.scriptHelp')}</span>
              </label>
              <p className="text-[11.5px] text-neutral-400">{t('channelsUi.shops.sharedNote')}</p>
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="h-9 rounded-lg border border-neutral-200 px-3 text-body-md dark:border-white/10"
                >
                  {t('common.cancel')}
                </button>
                <Button
                  type="button"
                  loading={saving}
                  onClick={() => void save()}
                >
                  {t('common.save')}
                </Button>
              </div>
            </ModalBody>
          ) : null}
        </SheetContent>
      </Sheet>

      <Dialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <SettingsModalContent>
          <SettingsModalHeader
            title={t('channelsUi.shops.deleteTitle')}
            description={t('channelsUi.shops.deleteDesc', { name: pendingDelete?.name ?? '' })}
          />
          <SettingsModalBody>
            <p className="text-body-md text-neutral-500">
              {t('channelsUi.shops.deleteHelp')}
            </p>
          </SettingsModalBody>
          <SettingsModalFooter>
            <button
              type="button"
              onClick={() => setPendingDelete(null)}
              className="h-9 rounded-lg border border-neutral-200 px-3 text-body-md dark:border-white/10"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void remove()}
              className="h-9 rounded-lg bg-red-600 px-3 text-body-md text-white disabled:opacity-60"
            >
              {t('common.delete')}
            </button>
          </SettingsModalFooter>
        </SettingsModalContent>
      </Dialog>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
