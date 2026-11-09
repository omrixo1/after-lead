import { useCallback, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, ListTree, Plus, Settings2, Warehouse as WarehouseIcon } from 'lucide-react'
import { EmptyState, PageHeader, toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { WmsStructureSkeleton } from '@/components/skeletons/page-skeletons'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  addStructureBins,
  addStructureLevel,
  createStructureZone,
  fetchStructure,
  renameStructureAisle,
  renameStructureZone,
  structureScopeLocationIds,
} from '@/lib/wms-structure-api'
import { normalizeAisle } from '@afterlead/shared'

import { AddRacksPanel, type RackPrefill } from './AddRacksPanel'
import { DeactivateFlow, type DeactivateRequest } from './DeactivateFlow'
import { LabelFormatSelect } from './LabelFormatSelect'
import { LocationDrawer } from './LocationDrawer'
import { NamingRuleDialog } from './NamingRuleEditor'
import { OnboardingGuide } from './OnboardingGuide'
import { StructureTree, type TreeAction } from './StructureTree'
import { PromptDialog } from './structure-ui'
import { useCanEditStructure, useLabelFormat, usePrintLabels, useWmsWarehouse } from './structure-utils'

type Prompt =
  | { kind: 'zoneCreate' }
  | { kind: 'zoneRename'; areaId: string; name: string }
  | { kind: 'aisleRename'; aisle: string }
  | { kind: 'addLevel'; aisle: string; rackNo: number; bins: number }
  | { kind: 'addBins'; aisle: string; rackNo: number; levelNo: number }
  | null

export function WmsStructurePage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const canEdit = useCanEditStructure()
  const { warehouseId, warehouses, loading: whLoading } = useWmsWarehouse()
  const [labelFormat, setLabelFormat] = useLabelFormat()
  const { print } = usePrintLabels()
  const formRef = useRef<HTMLDivElement>(null)
  const [prefill, setPrefill] = useState<RackPrefill | null>(null)
  const [prompt, setPrompt] = useState<Prompt>(null)
  const [deactivate, setDeactivate] = useState<DeactivateRequest>(null)
  const [ruleOpen, setRuleOpen] = useState(false)
  const [binId, setBinId] = useState<string | null>(null)

  const structureQ = useQuery({
    queryKey: scope && warehouseId ? queryKeys.wms.structure(scope, warehouseId) : ['wms', 'structure', 'disabled'],
    queryFn: () => fetchStructure(token!, warehouseId!),
    enabled: Boolean(token && scope && warehouseId),
  })
  const structure = structureQ.data

  const refresh = useCallback(() => {
    if (scope) void qc.invalidateQueries({ queryKey: queryKeys.wms.all(scope) })
  }, [qc, scope])
  const closeDeactivate = useCallback(() => setDeactivate(null), [])

  const scrollToForm = () => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  const onAction = (a: TreeAction) => {
    switch (a.type) {
      case 'addRacks':
        setPrefill({ areaId: a.areaId, aisle: a.aisle || structure?.aisles[0] || 'A', nonce: Date.now() })
        scrollToForm()
        break
      case 'renameZone':
        setPrompt({ kind: 'zoneRename', areaId: a.areaId, name: a.name })
        break
      case 'renameAisle':
        setPrompt({ kind: 'aisleRename', aisle: a.aisle })
        break
      case 'addLevel':
        setPrompt({ kind: 'addLevel', aisle: a.aisle, rackNo: a.rackNo, bins: a.bins })
        break
      case 'addBins':
        setPrompt({ kind: 'addBins', aisle: a.aisle, rackNo: a.rackNo, levelNo: a.levelNo })
        break
      case 'deactivate':
        setDeactivate({ scope: a.scope, label: a.label })
        break
      case 'print':
        void print(a.ids, labelFormat, a.name)
        break
      case 'openBin':
        setBinId(a.locationId)
        break
    }
  }

  const submitPrompt = async (value: string) => {
    if (!token || !warehouseId || !prompt) return
    switch (prompt.kind) {
      case 'zoneCreate': {
        const z = await createStructureZone(token, warehouseId, value)
        toast.success(t('wms.structure.zone.created', { name: z.name }))
        if (scope) await qc.invalidateQueries({ queryKey: queryKeys.wms.all(scope) })
        setPrefill({ areaId: z.id, nonce: Date.now() })
        return
      }
      case 'zoneRename':
        await renameStructureZone(token, warehouseId, prompt.areaId, value)
        toast.success(t('wms.structure.saved'))
        break
      case 'aisleRename': {
        const r = await renameStructureAisle(token, warehouseId, prompt.aisle, value)
        toast.success(t('wms.structure.rename.aisleDone', { n: r.renamed }))
        break
      }
      case 'addLevel': {
        const r = await addStructureLevel(token, warehouseId, {
          aisle: prompt.aisle,
          rackNo: prompt.rackNo,
          bins: Number(value),
        })
        toast.success(t('wms.structure.form.created', { n: r.created, first: r.first ?? '', last: r.last ?? '' }))
        break
      }
      case 'addBins': {
        const r = await addStructureBins(token, warehouseId, {
          aisle: prompt.aisle,
          rackNo: prompt.rackNo,
          levelNo: prompt.levelNo,
          count: Number(value),
        })
        toast.success(t('wms.structure.form.created', { n: r.created, first: r.first ?? '', last: r.last ?? '' }))
        break
      }
    }
    refresh()
  }

  const header = (
    <PageHeader
      title={t('wms.structure.title')}
      actions={
        <>
          <LabelFormatSelect value={labelFormat} onChange={setLabelFormat} />
          <Button variant="secondary" onClick={() => setRuleOpen(true)}>
            <Settings2 className="size-3.5" />
            {t('wms.structure.rule.button')}
          </Button>
          <Button asChild variant="secondary">
            <Link to="/app/wms/locations">
              <ListTree className="size-3.5" />
              {t('nav.warehouse.locations')}
            </Link>
          </Button>
          <Button asChild variant="secondary">
            <Link to="/app/products/locations">
              <Building2 className="size-3.5" />
              {t('nav.products.warehouses')}
            </Link>
          </Button>
        </>
      }
    />
  )

  if (whLoading || (warehouseId && structureQ.isLoading)) {
    return (
      <div className="p-4 md:p-5">
        <WmsStructureSkeleton />
      </div>
    )
  }

  if (!warehouseId || !warehouses.length) {
    return (
      <div className="p-4 md:p-5">
        {header}
        <EmptyState
          icon={WarehouseIcon}
          title={t('wms.structure.noWarehouse.title')}
          description={t('wms.structure.noWarehouse.body')}
          action={
            <Button asChild>
              <Link to="/app/products/locations">{t('nav.products.warehouses')}</Link>
            </Button>
          }
        />
      </div>
    )
  }

  if (!structure) {
    return (
      <div className="p-4 md:p-5">
        {header}
        <EmptyState
          icon={WarehouseIcon}
          title={t('wms.structure.err.generic')}
          action={
            <Button variant="secondary" onClick={() => void structureQ.refetch()}>
              {t('wms.structure.retry')}
            </Button>
          }
        />
      </div>
    )
  }

  const totals = structure.totals
  const kpis = [
    { label: t('wms.structure.kpi.bins'), value: totals.bins },
    { label: t('wms.structure.kpi.empty'), value: totals.emptyBins },
    { label: t('wms.structure.kpi.full'), value: totals.fullBins },
    { label: t('wms.structure.kpi.units'), value: totals.onHand },
  ]
  const hasTree = structure.zones.length > 0

  return (
    <div className="flex flex-col gap-4 p-4 md:p-5">
      {header}

      {!structure.hasStructure ? (
        <OnboardingGuide
          hasZone={structure.areas.length > 0}
          hasRacks={structure.hasStructure}
          canEdit={canEdit}
          onAddZone={() => setPrompt({ kind: 'zoneCreate' })}
          onAddRacks={scrollToForm}
          onPrint={() => void print(structureScopeLocationIds(structure, {}), labelFormat, 'all')}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {kpis.map((k) => (
            <div
              key={k.label}
              className="rounded-xl border border-neutral-200 bg-white px-4 py-3 dark:border-white/[0.08] dark:bg-neutral-900"
            >
              <p className="text-[12px] text-neutral-500">{k.label}</p>
              <p className="mt-0.5 text-[22px] font-semibold tabular-nums">{k.value}</p>
            </div>
          ))}
        </div>
      )}

      {canEdit ? (
        <AddRacksPanel
          ref={formRef}
          warehouseId={warehouseId}
          structure={structure}
          canEdit={canEdit}
          prefill={prefill}
          onAddZone={() => setPrompt({ kind: 'zoneCreate' })}
          onCreated={refresh}
        />
      ) : null}

      {hasTree ? (
        <StructureTree
          key={warehouseId}
          structure={structure}
          canEdit={canEdit}
          onAction={onAction}
        />
      ) : canEdit ? null : (
        <EmptyState icon={WarehouseIcon} title={t('wms.structure.emptyReadOnly')} />
      )}

      {canEdit && hasTree ? (
        <div className="flex justify-center">
          <Button variant="ghost" onClick={() => setPrompt({ kind: 'zoneCreate' })}>
            <Plus className="size-3.5" />
            {t('wms.structure.zone.add')}
          </Button>
        </div>
      ) : null}

      <PromptDialog
        open={prompt?.kind === 'zoneCreate'}
        onOpenChange={(o) => !o && setPrompt(null)}
        title={t('wms.structure.zone.addTitle')}
        description={t('wms.structure.zone.addHelp')}
        label={t('wms.structure.zone.name')}
        initialValue=""
        maxLength={40}
        submitLabel={t('wms.structure.zone.add')}
        onSubmit={submitPrompt}
      />
      <PromptDialog
        open={prompt?.kind === 'zoneRename'}
        onOpenChange={(o) => !o && setPrompt(null)}
        title={t('wms.structure.zone.renameTitle')}
        label={t('wms.structure.zone.name')}
        initialValue={prompt?.kind === 'zoneRename' ? prompt.name : ''}
        maxLength={40}
        submitLabel={t('common.save')}
        onSubmit={submitPrompt}
      />
      <PromptDialog
        open={prompt?.kind === 'aisleRename'}
        onOpenChange={(o) => !o && setPrompt(null)}
        title={t('wms.structure.rename.aisleTitle', { aisle: prompt?.kind === 'aisleRename' ? prompt.aisle : '' })}
        description={t('wms.structure.rename.aisleHelp')}
        label={t('wms.structure.form.aisle')}
        initialValue={prompt?.kind === 'aisleRename' ? prompt.aisle : ''}
        maxLength={3}
        transform={normalizeAisle}
        submitLabel={t('common.save')}
        onSubmit={submitPrompt}
      />
      <PromptDialog
        open={prompt?.kind === 'addLevel'}
        onOpenChange={(o) => !o && setPrompt(null)}
        title={t('wms.structure.action.addLevel')}
        description={t('wms.structure.addLevel.help')}
        label={t('wms.structure.form.bins')}
        type="number"
        min={1}
        max={50}
        initialValue={prompt?.kind === 'addLevel' ? String(prompt.bins) : '1'}
        submitLabel={t('wms.structure.action.addLevel')}
        onSubmit={submitPrompt}
      />
      <PromptDialog
        open={prompt?.kind === 'addBins'}
        onOpenChange={(o) => !o && setPrompt(null)}
        title={t('wms.structure.action.addBins')}
        description={t('wms.structure.addBins.help')}
        label={t('wms.structure.addBins.count')}
        type="number"
        min={1}
        max={50}
        initialValue="1"
        submitLabel={t('wms.structure.action.addBins')}
        onSubmit={submitPrompt}
      />

      <DeactivateFlow warehouseId={warehouseId} request={deactivate} onClose={closeDeactivate} onDone={refresh} />
      <NamingRuleDialog open={ruleOpen} onOpenChange={setRuleOpen} canEdit={canEdit} />
      <LocationDrawer
        warehouseId={warehouseId}
        locationId={binId}
        canEdit={canEdit}
        labelFormat={labelFormat}
        onClose={() => setBinId(null)}
        onDeactivate={(id, code) => {
          setBinId(null)
          setDeactivate({ scope: { locationIds: [id] }, label: code })
        }}
      />
    </div>
  )
}
