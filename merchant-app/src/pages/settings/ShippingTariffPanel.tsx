import { useCallback, useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button, IconButton } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import {
  fetchShippingTariff,
  publishShippingTariff,
  type TariffZone,
} from '@/lib/shipping-tariff-api'
import {
  SettingsAddButton,
  SettingsEmptyList,
  SettingsField,
  SettingsFieldGrid,
  SettingsSection,
  SettingsToggleRow,
  sx,
} from '@/pages/settings/settings-ui'
import { SkeletonForm } from '@afterlead/ui'

type Scope =
  | { carrierAccountId: string }
  | { fulfillmentAccountId: string }
  | { scopeKey: string }

type Draft = {
  baseDeliveryFee: string
  returnFeeSameAsDelivery: boolean
  returnFee: string
  relanceFreeCount: string
  relanceFee: string
  zones: Array<{ governorate: string; delegation: string; deliveryFee: string }>
}

const emptyDraft = (): Draft => ({
  baseDeliveryFee: '7.000',
  returnFeeSameAsDelivery: true,
  returnFee: '',
  relanceFreeCount: '2',
  relanceFee: '0',
  zones: [],
})

/** Grille tarifaire hybride (estimé) — montants fixes TND, jamais de %. */
export function ShippingTariffPanel({
  scope,
  title,
  canManage,
  bare = false,
}: {
  scope: Scope
  title?: string
  canManage: boolean
  /** When true, render fields only (no outer SettingsSection) — for tab embeds. */
  bare?: boolean
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [validFrom, setValidFrom] = useState('')

  const scopeKey =
    'carrierAccountId' in scope
      ? `c:${scope.carrierAccountId}`
      : 'fulfillmentAccountId' in scope
        ? `f:${scope.fulfillmentAccountId}`
        : `s:${scope.scopeKey}`

  const load = useCallback(() => {
    if (!token) return
    setLoading(true)
    const resolved: Scope =
      scopeKey.startsWith('c:')
        ? { carrierAccountId: scopeKey.slice(2) }
        : scopeKey.startsWith('f:')
          ? { fulfillmentAccountId: scopeKey.slice(2) }
          : { scopeKey: scopeKey.slice(2) }
    fetchShippingTariff(token, resolved)
      .then((tariff) => {
        const cur = tariff.current
        if (!cur) {
          setDraft(emptyDraft())
          return
        }
        setDraft({
          baseDeliveryFee: cur.baseDeliveryFee.toFixed(3),
          returnFeeSameAsDelivery: cur.returnFeeSameAsDelivery,
          returnFee: cur.returnFee != null ? cur.returnFee.toFixed(3) : '',
          relanceFreeCount: String(cur.relanceFreeCount),
          relanceFee: cur.relanceFee.toFixed(3),
          zones: cur.zones.map((z: TariffZone) => ({
            governorate: z.governorate,
            delegation: z.delegation ?? '',
            deliveryFee: Number(z.deliveryFee).toFixed(3),
          })),
        })
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false))
  }, [token, scopeKey])

  useEffect(() => {
    load()
  }, [load])

  async function save() {
    if (!token || !canManage) return
    const base = Number(draft.baseDeliveryFee)
    const relanceFee = Number(draft.relanceFee)
    const relanceFreeCount = Math.max(0, Math.floor(Number(draft.relanceFreeCount)))
    if (!Number.isFinite(base) || base < 0) {
      setError(t('settings.shipping.tariff.invalidBase'))
      return
    }
    setSaving(true)
    setError(null)
    try {
      const resolved: Scope =
        scopeKey.startsWith('c:')
          ? { carrierAccountId: scopeKey.slice(2) }
          : scopeKey.startsWith('f:')
            ? { fulfillmentAccountId: scopeKey.slice(2) }
            : { scopeKey: scopeKey.slice(2) }
      await publishShippingTariff(token, {
        ...resolved,
        validFrom: validFrom || undefined,
        baseDeliveryFee: base,
        returnFeeSameAsDelivery: draft.returnFeeSameAsDelivery,
        returnFee: draft.returnFeeSameAsDelivery
          ? null
          : draft.returnFee
            ? Number(draft.returnFee)
            : null,
        relanceFreeCount,
        relanceFee: Number.isFinite(relanceFee) ? relanceFee : 0,
        zones: draft.zones
          .filter((z) => z.governorate.trim())
          .map((z) => ({
            governorate: z.governorate.trim(),
            delegation: z.delegation.trim() || null,
            deliveryFee: Number(z.deliveryFee),
          })),
      })
      setValidFrom('')
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.shipping.tariff.saveError'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <SkeletonForm fields={3} className="py-4" />
    )
  }

  const body = (
    <>
      {error ? (
        <p className="mb-2 text-body-sm text-red-600 dark:text-red-400">{error}</p>
      ) : null}
      <SettingsField
        label={t('settings.shipping.tariff.baseFee')}
        tip={t('settings.shipping.tariff.baseFeeHelp')}
        kind="number"
      >
        <input
          className={sx.control}
          disabled={!canManage}
          inputMode="decimal"
          value={draft.baseDeliveryFee}
          onChange={(e) => setDraft((d) => ({ ...d, baseDeliveryFee: e.target.value }))}
        />
      </SettingsField>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-body-md text-neutral-800 dark:text-neutral-100">
            {t('settings.shipping.tariff.zones')}
          </p>
          {canManage && draft.zones.length > 0 ? (
            <SettingsAddButton
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  zones: [...d.zones, { governorate: '', delegation: '', deliveryFee: d.baseDeliveryFee }],
                }))
              }
            >
              {t('settings.shipping.tariff.addZone')}
            </SettingsAddButton>
          ) : null}
        </div>
        {draft.zones.length === 0 ? (
          <SettingsEmptyList
            action={
              canManage ? (
                <SettingsAddButton
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      zones: [...d.zones, { governorate: '', delegation: '', deliveryFee: d.baseDeliveryFee }],
                    }))
                  }
                >
                  {t('settings.shipping.tariff.addZone')}
                </SettingsAddButton>
              ) : null
            }
          >
            {t('settings.shipping.tariff.noZones')}
          </SettingsEmptyList>
        ) : (
          <ul className="space-y-2">
            {draft.zones.map((z, i) => (
              <li key={i} className="grid grid-cols-[1fr_1fr_90px_auto] gap-2">
                <input
                  className={sx.control}
                  disabled={!canManage}
                  placeholder={t('settings.shipping.tariff.governorate')}
                  value={z.governorate}
                  onChange={(e) =>
                    setDraft((d) => {
                      const zones = [...d.zones]
                      zones[i] = { ...zones[i]!, governorate: e.target.value }
                      return { ...d, zones }
                    })
                  }
                />
                <input
                  className={sx.control}
                  disabled={!canManage}
                  placeholder={t('settings.shipping.tariff.delegation')}
                  value={z.delegation}
                  onChange={(e) =>
                    setDraft((d) => {
                      const zones = [...d.zones]
                      zones[i] = { ...zones[i]!, delegation: e.target.value }
                      return { ...d, zones }
                    })
                  }
                />
                <input
                  className={sx.control}
                  disabled={!canManage}
                  inputMode="decimal"
                  value={z.deliveryFee}
                  onChange={(e) =>
                    setDraft((d) => {
                      const zones = [...d.zones]
                      zones[i] = { ...zones[i]!, deliveryFee: e.target.value }
                      return { ...d, zones }
                    })
                  }
                />
                {canManage ? (
                  <IconButton
                    type="button"
                    variant="ghost"
                    className="size-9"
                    icon={<Trash2 className="size-3.5" />}
                    label={t('common.delete')}
                    onClick={() =>
                      setDraft((d) => ({ ...d, zones: d.zones.filter((_, j) => j !== i) }))
                    }
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <SettingsToggleRow
        label={t('settings.shipping.tariff.returnSame')}
        tip={t('settings.shipping.tariff.returnSameHelp')}
        checked={draft.returnFeeSameAsDelivery}
        disabled={!canManage}
        onCheckedChange={(v) => setDraft((d) => ({ ...d, returnFeeSameAsDelivery: v }))}
      />
      {!draft.returnFeeSameAsDelivery ? (
        <SettingsField label={t('settings.shipping.tariff.returnFee')} kind="number">
          <input
            className={sx.control}
            disabled={!canManage}
            inputMode="decimal"
            value={draft.returnFee}
            onChange={(e) => setDraft((d) => ({ ...d, returnFee: e.target.value }))}
          />
        </SettingsField>
      ) : null}

      <SettingsFieldGrid>
        <SettingsField
          label={t('settings.shipping.tariff.relanceFree')}
          tip={t('settings.shipping.tariff.relanceFreeHelp')}
          kind="number"
        >
          <input
            className={sx.control}
            disabled={!canManage}
            inputMode="numeric"
            value={draft.relanceFreeCount}
            onChange={(e) => setDraft((d) => ({ ...d, relanceFreeCount: e.target.value }))}
          />
        </SettingsField>
        <SettingsField label={t('settings.shipping.tariff.relanceFee')} kind="number">
          <input
            className={sx.control}
            disabled={!canManage}
            inputMode="decimal"
            value={draft.relanceFee}
            onChange={(e) => setDraft((d) => ({ ...d, relanceFee: e.target.value }))}
          />
        </SettingsField>
      </SettingsFieldGrid>

      <SettingsField
        label={t('settings.shipping.tariff.validFrom')}
        tip={t('settings.shipping.tariff.validFromHelp')}
        kind="date"
      >
        <input
          type="datetime-local"
          className={sx.control}
          disabled={!canManage}
          value={validFrom}
          onChange={(e) => setValidFrom(e.target.value)}
        />
      </SettingsField>

      {canManage ? (
        <Button type="button" loading={saving} onClick={() => void save()}>
          {t('settings.shipping.tariff.publish')}
        </Button>
      ) : null}
    </>
  )

  if (bare) return <div className="px-1 py-1">{body}</div>

  return (
    <SettingsSection span="2" title={title ?? t('settings.shipping.tariff.title')} tip={t('settings.shipping.tariff.lead')}>
      {body}
    </SettingsSection>
  )
}
