import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Building2,
  ListTree,
  MoreHorizontal,
  PartyPopper,
  Pencil,
  Plus,
  Power,
  Printer,
  Settings2,
  Warehouse as WarehouseIcon,
  X,
} from 'lucide-react'
import { EmptyState, PageHeader, toast, TweenNumber } from '@afterlead/ui'
import { normalizeAisle } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { WmsStructureSkeleton } from '@/components/skeletons/page-skeletons'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  RowActions,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import { localizeLayoutName } from '@/pages/wms/layout/layout-names'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  addStructureBins,
  addStructureLevel,
  fetchStructure,
  renameStructureAisle,
  renameStructureZone,
  structureScopeLocationIds,
  type WarehouseStructure,
} from '@/lib/wms-structure-api'

import { AddShelvesWizard, type WizardPrefill, type WizardResult } from './AddShelvesWizard'
import { AisleCard, type AisleAction } from './AisleCard'
import { ArchiveEmptyDialog } from './ArchiveEmptyDialog'
import { DeactivateFlow, type DeactivateRequest } from './DeactivateFlow'
import { LocationDrawer } from './LocationDrawer'
import { NamingRuleDialog } from './NamingRuleEditor'
import { OrganizeSheet } from './OrganizeSheet'
import { AreaFlagIcons, GeneralStockCard, UnorganizedCard } from './PlacesOverview'
import { PrintLabelsDialog, type PrintRequest } from './PrintLabelsDialog'
import { FillLegend, ShelfIllustration } from './shelf-visual'
import { PromptDialog } from './structure-ui'
import {
  FILL_LABEL,
  LABEL_FORMATS,
  useCanEditStructure,
  useLabelFormat,
  usePrintLabels,
  useWmsWarehouse,
  type LabelFormat,
} from './structure-utils'

type Prompt =
  | { kind: 'zoneRename'; areaId: string; name: string }
  | { kind: 'aisleRename'; aisle: string }
  | { kind: 'addLevelAisle'; aisle: string; bins: number }
  | { kind: 'addLevel'; aisle: string; rackNo: number; bins: number }
  | { kind: 'addBins'; aisle: string; rackNo: number; levelNo: number }
  | null

type Tip = { warehouseId: string; aisle: string; from: number; to: number }

function newRackIds(structure: WarehouseStructure | undefined, tip: Tip) {
  if (!structure) return []
  return structure.zones.flatMap((z) =>
    z.aisles
      .filter((a) => a.aisle === tip.aisle)
      .flatMap((a) =>
        a.racks
          .filter((r) => r.rackNo >= tip.from && r.rackNo <= tip.to)
          .flatMap((r) => r.levels.flatMap((l) => l.bins.map((b) => b.locationId))),
      ),
  )
}

export function WmsStructurePage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const canEdit = useCanEditStructure()
  const { warehouseId, warehouses, loading: whLoading } = useWmsWarehouse()
  const [labelFormat, setLabelFormat] = useLabelFormat()
  const { print, busy: printing } = usePrintLabels()
  const [wizard, setWizard] = useState<WizardPrefill | null>(null)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [prompt, setPrompt] = useState<Prompt>(null)
  const [deactivate, setDeactivate] = useState<DeactivateRequest>(null)
  const [ruleOpen, setRuleOpen] = useState(false)
  const [binId, setBinId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [highlight, setHighlight] = useState<string | null>(null)
  const [tip, setTip] = useState<Tip | null>(null)
  const [organizeOpen, setOrganizeOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [printReq, setPrintReq] = useState<PrintRequest>(null)

  const structureKey = scope && warehouseId ? queryKeys.wms.structure(scope, warehouseId) : null
  const structureQ = useQuery({
    queryKey: structureKey ?? ['wms', 'structure', 'disabled'],
    queryFn: () => fetchStructure(token!, warehouseId!),
    enabled: Boolean(token && structureKey),
    placeholderData: keepPreviousData,
  })
  const structure = structureQ.data

  const refresh = useCallback(async () => {
    if (scope) await qc.invalidateQueries({ queryKey: queryKeys.wms.all(scope) })
  }, [qc, scope])
  const closeDeactivate = useCallback(() => setDeactivate(null), [])

  useEffect(() => {
    if (!highlight) return
    const id = window.setTimeout(() => setHighlight(null), 6000)
    return () => window.clearTimeout(id)
  }, [highlight])

  const openWizard = (aisle?: string, zone?: string) => {
    setWizard({ aisle, zone, nonce: Date.now() })
    setWizardOpen(true)
  }

  const onCreated = async (r: WizardResult, printNow: boolean) => {
    toast.success(t('wms.shelves.created', { aisle: r.aisle, n: r.created }), { durationMs: 5000 })
    await refresh()
    if (!warehouseId) return
    const created: Tip = { warehouseId, aisle: r.aisle, from: r.startRack, to: r.startRack + r.rackCount - 1 }
    setExpanded(null)
    setHighlight(r.aisle)
    if (printNow) {
      setTip(null)
      const fresh = structureKey ? qc.getQueryData<WarehouseStructure>(structureKey) : undefined
      await print(newRackIds(fresh, created), labelFormat, `aisle-${r.aisle}`)
    } else {
      setTip(created)
    }
  }

  const onAction = (a: AisleAction) => {
    switch (a.type) {
      case 'addShelves':
        openWizard(a.aisle)
        break
      case 'addLevelAisle':
        setPrompt({ kind: 'addLevelAisle', aisle: a.aisle, bins: a.bins })
        break
      case 'addLevel':
        setPrompt({ kind: 'addLevel', aisle: a.aisle, rackNo: a.rackNo, bins: a.bins })
        break
      case 'addBins':
        setPrompt({ kind: 'addBins', aisle: a.aisle, rackNo: a.rackNo, levelNo: a.levelNo })
        break
      case 'renameAisle':
        setPrompt({ kind: 'aisleRename', aisle: a.aisle })
        break
      case 'deactivate':
        setDeactivate({ scope: a.scope, label: a.label })
        break
      case 'print':
        setPrintReq({ ids: a.ids, name: a.name })
        break
      case 'openBin':
        setBinId(a.locationId)
        break
    }
  }

  const submitPrompt = async (value: string) => {
    if (!token || !warehouseId || !prompt) return
    switch (prompt.kind) {
      case 'zoneRename':
        await renameStructureZone(token, warehouseId, prompt.areaId, value)
        toast.success(t('wms.structure.saved'))
        break
      case 'aisleRename': {
        const r = await renameStructureAisle(token, warehouseId, prompt.aisle, value)
        toast.success(t('wms.structure.rename.aisleDone', { n: r.renamed }))
        break
      }
      case 'addLevelAisle': {
        const racks = structure?.zones.flatMap((z) => z.aisles).find((x) => x.aisle === prompt.aisle)?.racks ?? []
        let created = 0
        for (const rack of racks) {
          const r = await addStructureLevel(token, warehouseId, { aisle: prompt.aisle, rackNo: rack.rackNo, bins: Number(value) })
          created += r.created
        }
        toast.success(t('wms.shelves.levelAdded', { n: created }))
        break
      }
      case 'addLevel': {
        const r = await addStructureLevel(token, warehouseId, { aisle: prompt.aisle, rackNo: prompt.rackNo, bins: Number(value) })
        toast.success(t('wms.shelves.levelAdded', { n: r.created }))
        break
      }
      case 'addBins': {
        const r = await addStructureBins(token, warehouseId, {
          aisle: prompt.aisle,
          rackNo: prompt.rackNo,
          levelNo: prompt.levelNo,
          count: Number(value),
        })
        toast.success(t('wms.shelves.placesAdded', { n: r.created }))
        break
      }
    }
    await refresh()
  }

  const header = (
    <PageHeader
      title={t('wms.shelves.title')}
      actions={
        <>
          {canEdit && structure?.hasLocations ? (
            <Button onClick={() => openWizard()}>
              <Plus className="size-4" />
              {t('wms.shelves.add')}
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="icon" aria-label={t('wms.shelves.more')}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={() => setRuleOpen(true)}>
                <Settings2 className="size-3.5" />
                {t('wms.structure.rule.button')}
              </DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <Printer className="size-3.5" />
                  {t('wms.structure.labels.defaultSize')}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup value={labelFormat} onValueChange={(v) => setLabelFormat(v as LabelFormat)}>
                    {LABEL_FORMATS.map((f) => (
                      <DropdownMenuRadioItem key={f} value={f}>
                        {f === 'A4' ? t('wms.structure.labels.a4') : f.replace('x', '×')}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to="/app/wms/locations">
                  <ListTree className="size-3.5" />
                  {t('nav.warehouse.locations')}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/app/products/locations">
                  <Building2 className="size-3.5" />
                  {t('nav.products.warehouses')}
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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
  const strip = [
    { label: t('wms.shelves.strip.places'), value: totals.bins, tone: 'text-neutral-900 dark:text-neutral-50' },
    { label: t('wms.shelves.strip.used'), value: totals.bins - totals.emptyBins, tone: 'text-emerald-600 dark:text-emerald-400' },
    { label: t('wms.shelves.strip.free'), value: totals.emptyBins, tone: 'text-sky-600 dark:text-sky-400' },
  ]
  const showZones = structure.zones.length > 1 || structure.zones.some((z) => z.areaId)
  const activeTip = tip?.warehouseId === warehouseId ? tip : null
  const tipIds = activeTip ? newRackIds(structure, activeTip) : []

  return (
    <div className="flex flex-col gap-5 p-4 md:p-5">
      {header}

      {!structure.hasLocations ? (
        <div className="flex flex-col items-center gap-6 rounded-3xl border border-neutral-200 bg-gradient-to-b from-primary/[0.04] to-transparent px-6 py-14 text-center dark:border-white/[0.08]">
          <div className="w-full max-w-[380px]">
            <ShelfIllustration type="SHELVING" units={3} levels={3} places={3} height={170} labels={false} demo />
          </div>
          <div className="space-y-2">
            <h2 className="text-display-sm leading-8">{t('wms.shelves.empty.title')}</h2>
            <p className="text-heading-md text-neutral-500">
              {canEdit ? t('wms.shelves.empty.body') : t('wms.structure.emptyReadOnly')}
            </p>
          </div>
          {canEdit ? (
            <Button size="lg" className="h-12 rounded-xl px-6 text-heading-lg" onClick={() => openWizard()}>
              <Plus className="size-5" />
              {t('wms.shelves.empty.cta')}
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          {structure.generalStock || structure.unorganized.count ? (
            <div className="grid items-stretch gap-3 md:grid-cols-2">
              {structure.generalStock ? <GeneralStockCard general={structure.generalStock} onOpen={setBinId} /> : null}
              {structure.unorganized.count ? (
                <UnorganizedCard
                  unorganized={structure.unorganized}
                  canEdit={canEdit}
                  onOrganize={() => setOrganizeOpen(true)}
                  onArchive={() => setArchiveOpen(true)}
                  onOpen={setBinId}
                />
              ) : null}
            </div>
          ) : null}

          {!structure.hasStructure ? (
            <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-neutral-300 px-6 py-8 text-center dark:border-white/15">
              <div className="w-full max-w-[260px]">
                <ShelfIllustration type="SHELVING" units={3} levels={3} places={3} height={110} labels={false} demo />
              </div>
              <div className="space-y-1">
                <h2 className="text-heading-lg">{t('wms.shelves.first.title')}</h2>
                <p className="text-heading-md text-neutral-500">{t('wms.shelves.first.body')}</p>
              </div>
              {canEdit ? (
                <Button onClick={() => openWizard()}>
                  <Plus className="size-4" />
                  {t('wms.shelves.add')}
                </Button>
              ) : null}
            </div>
          ) : null}

          {structure.hasStructure ? (
          <>
          <div className="grid grid-cols-3 gap-3">
            {strip.map((s) => (
              <div
                key={s.label}
                className="rounded-2xl border border-surface-border bg-surface-2 shadow-card px-5 py-4"
              >
                <p className="text-label text-neutral-500">{s.label}</p>
                <TweenNumber value={s.value} className={cn('mt-0.5 block text-display-md leading-9 tabular-nums', s.tone)} />
              </div>
            ))}
          </div>

          {activeTip ? (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-primary/30 bg-primary/[0.06] px-4 py-3 animate-in fade-in-0 slide-in-from-top-2">
              <PartyPopper className="size-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="text-heading-md">{t('wms.shelves.tip.title', { aisle: activeTip.aisle })}</p>
                <p className="text-heading-md text-neutral-600 dark:text-neutral-300">{t('wms.shelves.tip.body')}</p>
              </div>
              <Button
                disabled={!tipIds.length || printing}
                onClick={() => {
                  setPrintReq({ ids: tipIds, name: `aisle-${activeTip.aisle}` })
                  setTip(null)
                }}
              >
                <Printer className="size-4" />
                {t('wms.shelves.tip.print', { n: tipIds.length })}
              </Button>
              <Button variant="ghost" size="icon" aria-label={t('wms.shelves.tip.dismiss')} onClick={() => setTip(null)}>
                <X className="size-4" />
              </Button>
            </div>
          ) : null}

          <FillLegend
            items={(['empty', 'partial', 'full'] as const).map((f) => ({ fill: f, label: t(FILL_LABEL[f]) }))}
          />

          {structure.zones.map((zone) => {
            const zoneName = zone.name ? localizeLayoutName(zone.name, t) : t('wms.structure.zone.none')
            const area = zone.areaId ? structure.areas.find((a) => a.id === zone.areaId) : undefined
            return (
              <section key={zone.areaId ?? 'none'} className="space-y-3">
                {showZones ? (
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="flex items-center gap-2 text-heading-lg">
                      {zoneName}
                      {area ? <AreaFlagIcons area={area} /> : null}
                    </h2>
                    <RowActions label={zoneName}>
                      {canEdit ? (
                        <DropdownMenuItem onSelect={() => openWizard(undefined, zone.name ?? undefined)}>
                          <Plus className="size-3.5" />
                          {t('wms.shelves.add')}
                        </DropdownMenuItem>
                      ) : null}
                      {canEdit && zone.areaId ? (
                        <DropdownMenuItem
                          onSelect={() => setPrompt({ kind: 'zoneRename', areaId: zone.areaId!, name: zone.name ?? '' })}
                        >
                          <Pencil className="size-3.5" />
                          {t('wms.structure.action.rename')}
                        </DropdownMenuItem>
                      ) : null}
                      <DropdownMenuItem
                        onSelect={() =>
                          setPrintReq({ ids: structureScopeLocationIds(structure, { areaId: zone.areaId }), name: zoneName })
                        }
                      >
                        <Printer className="size-3.5" />
                        {t('wms.structure.action.printLabels', { n: zone.stats.bins })}
                      </DropdownMenuItem>
                      {canEdit && zone.areaId ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-rose-600 focus:text-rose-700 dark:text-rose-400"
                            onSelect={() => setDeactivate({ scope: { areaId: zone.areaId! }, label: zoneName })}
                          >
                            <Power className="size-3.5" />
                            {t('wms.structure.action.deactivate')}
                          </DropdownMenuItem>
                        </>
                      ) : null}
                    </RowActions>
                  </div>
                ) : null}
                {zone.aisles.length ? (
                  <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                    {zone.aisles.map((a) => (
                      <AisleCard
                        key={a.aisle}
                        aisle={a}
                        areaId={zone.areaId}
                        expanded={expanded === a.aisle}
                        highlight={highlight === a.aisle}
                        canEdit={canEdit}
                        onToggle={() => setExpanded((cur) => (cur === a.aisle ? null : a.aisle))}
                        onAction={onAction}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-body-md text-neutral-500">{t('wms.structure.tree.zoneEmpty')}</p>
                )}
              </section>
            )
          })}

          </>
          ) : null}
        </>
      )}

      {canEdit ? (
        <AddShelvesWizard
          open={wizardOpen}
          onOpenChange={setWizardOpen}
          warehouseId={warehouseId}
          structure={structure}
          prefill={wizard}
          onCreated={onCreated}
        />
      ) : null}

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
        open={prompt?.kind === 'addLevelAisle' || prompt?.kind === 'addLevel'}
        onOpenChange={(o) => !o && setPrompt(null)}
        title={
          prompt?.kind === 'addLevelAisle'
            ? t('wms.shelves.addLevelAisle.title', { aisle: prompt.aisle })
            : t('wms.structure.action.addLevel')
        }
        description={t(prompt?.kind === 'addLevelAisle' ? 'wms.shelves.addLevelAisle.help' : 'wms.structure.addLevel.help')}
        label={t('wms.shelves.addLevel.places')}
        type="number"
        min={1}
        max={50}
        initialValue={prompt?.kind === 'addLevelAisle' || prompt?.kind === 'addLevel' ? String(prompt.bins) : '1'}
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

      <DeactivateFlow
        warehouseId={warehouseId}
        request={deactivate}
        onClose={closeDeactivate}
        onDone={() => void refresh()}
      />
      <NamingRuleDialog open={ruleOpen} onOpenChange={setRuleOpen} canEdit={canEdit} />
      {canEdit ? (
        <>
          <OrganizeSheet
            open={organizeOpen}
            onOpenChange={setOrganizeOpen}
            warehouseId={warehouseId}
            structure={structure}
            onDone={refresh}
          />
          <ArchiveEmptyDialog open={archiveOpen} onOpenChange={setArchiveOpen} warehouseId={warehouseId} onDone={refresh} />
        </>
      ) : null}
      <PrintLabelsDialog request={printReq} onClose={() => setPrintReq(null)} />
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
