import { useEffect, useState } from 'react'
import { toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useI18n } from '@/lib/i18n'
import { useStageLabel } from '@/lib/stage-label'
import { fetchWarehouses, type WarehouseRow } from '@/lib/inventory-api'
import { operationalWarehouses } from '@/lib/wms-warehouse'
import { getPosRegister, patchPosRegister, type PosRegister } from '@/lib/pos-api'
import { fetchBoutiques } from '@/lib/sales-channels-api'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import { usePosDeviceKey } from '@/pages/pos/pos-device'

type Opt = { id: string; name: string }

export function PosSettingsPage() {
  const { t } = useI18n()
  const stageLabel = useStageLabel()
  const { token } = useAuth()
  const deviceKey = usePosDeviceKey()
  const [reg, setReg] = useState<PosRegister | null>(null)
  const [boutiques, setBoutiques] = useState<Opt[]>([])
  const [warehouses, setWarehouses] = useState<Opt[]>([])
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!token) return
    void (async () => {
      const [r, b, w, wf] = await Promise.all([
        getPosRegister(token, deviceKey),
        fetchBoutiques(token).catch(() => ({ items: [] as Array<{ id: string; name: string }> })),
        fetchWarehouses(token).catch(() => [] as WarehouseRow[]),
        fetchWorkflow(token).catch(() => null),
      ])
      setReg(r)
      setBoutiques((b.items ?? []).map((x) => ({ id: x.id, name: x.name })))
      setWarehouses(operationalWarehouses(w ?? []).map((x) => ({ id: x.id, name: x.name })))
      const stageItems =
        wf?.stages?.filter((x) => x.globalStatus === 'DELIVERED' && x.enabled !== false) ?? []
      setStages(stageItems)
    })()
  }, [token, deviceKey])

  if (!reg) {
    return <div className="p-6 text-sm">{t('common.loading')}</div>
  }

  async function save() {
    if (!token || !reg) return
    setSaving(true)
    try {
      const next = await patchPosRegister(token, {
        deviceKey,
        boutiqueId: reg.boutiqueId,
        warehouseId: reg.warehouseId,
        completionStageId: reg.completionStageId,
        printReceipt: reg.printReceipt,
        allowSellWithoutStock: reg.allowSellWithoutStock,
        defaultCustomerName: reg.defaultCustomerName,
        name: reg.name,
      })
      setReg(next)
      setSaved(true)
      toast.success(t('pos.settings.saved'))
      window.setTimeout(() => setSaved(false), 2000)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-xl space-y-5 p-6">
      <div>
        <h1 className="text-[18px] font-semibold">{t('pos.settings.title')}</h1>
      </div>

      <Field label={t('pos.settings.channel')}>
        <p className="text-[14px] font-medium">
          {reg.channelName}{' '}
          <span className="ms-2 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] uppercase text-neutral-500 dark:bg-neutral-800">
            {t('pos.settings.system')}
          </span>
        </p>
      </Field>

      <Field label={t('pos.settings.boutique')}>
        <select
          className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-950"
          value={reg.boutiqueId}
          onChange={(e) => setReg({ ...reg, boutiqueId: e.target.value })}
        >
          {boutiques.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </Field>

      <Field label={t('pos.settings.warehouse')}>
        <select
          className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-950"
          value={reg.warehouseId}
          onChange={(e) => setReg({ ...reg, warehouseId: e.target.value })}
        >
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </Field>

      <Field label={t('pos.settings.completionStage')}>
        <select
          className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-950"
          value={reg.completionStageId ?? ''}
          onChange={(e) => setReg({ ...reg, completionStageId: e.target.value || null })}
        >
          <option value="">{t('pos.settings.stageDefault')}</option>
          {stages.map((s) => (
            <option key={s.id} value={s.id}>
              {stageLabel(s)}
            </option>
          ))}
        </select>
      </Field>

      <Field label={t('pos.settings.defaultCustomer')}>
        <input
          className="h-10 w-full rounded-xl border border-neutral-200 px-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-950"
          value={reg.defaultCustomerName}
          onChange={(e) => setReg({ ...reg, defaultCustomerName: e.target.value })}
        />
      </Field>

      <div className="flex items-center justify-between gap-4 rounded-xl border border-neutral-200 px-4 py-3 dark:border-neutral-700">
        <p className="text-[13px] font-medium">{t('pos.settings.printReceipt')}</p>
        <Switch
          checked={reg.printReceipt}
          onCheckedChange={(v) => setReg({ ...reg, printReceipt: v })}
        />
      </div>

      <div className="flex items-center justify-between gap-4 rounded-xl border border-neutral-200 px-4 py-3 dark:border-neutral-700">
        <div>
          <p className="text-[13px] font-medium">{t('pos.settings.sellWithoutStock')}</p>
          <p className="text-[12px] text-neutral-500">{t('pos.settings.sellWithoutStockHelp')}</p>
        </div>
        <Switch
          checked={reg.allowSellWithoutStock}
          onCheckedChange={(v) => setReg({ ...reg, allowSellWithoutStock: v })}
        />
      </div>

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="primary"
          loading={saving}
          feedback={saved ? 'success' : null}
          onClick={() => void save()}
        >
          {t('common.save')}
        </Button>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium">{label}</span>
      {children}
    </label>
  )
}
