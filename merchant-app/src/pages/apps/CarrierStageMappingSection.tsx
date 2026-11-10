import { useEffect, useState } from 'react'
import { ChevronDown, Plus, X } from 'lucide-react'

import { Button, IconButton } from '@afterlead/ui'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'

import {
  fetchCarrierStageMappings,
  putCarrierStageMapping,
  type CarrierStageMapping,
} from '@/lib/carrier-stage-mapping-api'
import type { OrderStatusApi } from '@/lib/orders-api'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useStageLabel } from '@/lib/stage-label'
import { cn } from '@/lib/utils'
import {
  defaultStageForStatus,
  hasStageChoice,
  resultingStage,
  visibleStagesForStatus,
} from '@/pages/settings/carrier-stage-logic'

/** Statuts normalisés productibles par un transporteur (libellés = statuts système). */
const CARRIER_STATUSES: OrderStatusApi[] = [
  'AT_FULFILLMENT',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERY_FAILED',
  'DELIVERED',
  'PAID',
  'RETURN_IN_TRANSIT',
  'RETURNED',
  'CANCELLED',
]

function statusLabelKey(status: OrderStatusApi): MessageKey {
  return `workflow.status.${status}` as MessageKey
}

const SELECT_CLASS =
  'h-9 w-auto min-w-[220px] rounded-lg border border-neutral-300 bg-white px-2 text-[13px] text-neutral-800 outline-none focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/10 disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:focus:ring-white/15'

export type CarrierMappingAccount = { id: string; label: string }

type Props = {
  token: string
  /** Comptes connectés (transporteurs + fulfillment), un bloc repliable par compte. */
  accounts: CarrierMappingAccount[]
  canManage: boolean
}

/**
 * « Correspondance des étapes » : le mapping brut → statut système reste fixe
 * par provider ; ici le marchand choisit l’étape visible cible par statut
 * normalisé (défaut toutes sociétés, exceptions par compte) et, en avancé,
 * par statut brut précis. Chaque ligne affiche l’étape réellement rejointe.
 */
export function CarrierStageMappingSection({ token, accounts, canManage }: Props) {
  const { t } = useI18n()
  const [mappings, setMappings] = useState<CarrierStageMapping[]>([])
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [statusColors, setStatusColors] = useState<Partial<Record<OrderStatusApi, string>>>({})
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void Promise.all([fetchCarrierStageMappings(token), fetchWorkflow(token)])
      .then(([mappingData, workflow]) => {
        if (cancelled) return
        setMappings(mappingData.items)
        setStages(workflow.stages)
        setStatusColors(
          Object.fromEntries(workflow.globalStatuses.map((row) => [row.status, row.color])),
        )
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  function valueFor(scopeAccountId: string | null, status: OrderStatusApi, rawStatus: string | null) {
    return (
      mappings.find(
        (row) => row.accountId === scopeAccountId && row.globalStatus === status && row.rawStatus === rawStatus,
      )?.stageId ?? ''
    )
  }

  async function save(
    scopeAccountId: string | null,
    status: OrderStatusApi,
    rawStatus: string | null,
    stageId: string | null,
  ) {
    setError(null)
    try {
      await putCarrierStageMapping(token, {
        accountId: scopeAccountId,
        globalStatus: status,
        rawStatus,
        stageId,
      })
      const next = await fetchCarrierStageMappings(token)
      setMappings(next.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    }
  }

  const shared = { stages, statusColors, canManage, valueFor, save }

  return (
    <div className="space-y-4">
      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#242424]">
        <div className="border-b border-neutral-100 px-5 py-3.5 dark:border-white/[0.06]">
          <h2 className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
            {t('settings.carrierStages.defaultTitle')}
          </h2>
          <p className="mt-0.5 text-[12px] text-neutral-500">{t('settings.carrierStages.defaultHelp')}</p>
        </div>
        <div className="px-2 py-1">
          {CARRIER_STATUSES.map((status) => (
            <StageSummaryRow
              key={status}
              {...shared}
              scopeAccountId={null}
              status={status}
            />
          ))}
        </div>
      </section>

      {accounts.map((account) => (
        <AccountSection key={account.id} {...shared} account={account} mappings={mappings} />
      ))}
    </div>
  )
}

type SharedProps = {
  stages: WorkflowStage[]
  statusColors: Partial<Record<OrderStatusApi, string>>
  canManage: boolean
  valueFor: (scopeAccountId: string | null, status: OrderStatusApi, rawStatus: string | null) => string
  save: (
    scopeAccountId: string | null,
    status: OrderStatusApi,
    rawStatus: string | null,
    stageId: string | null,
  ) => Promise<void>
}

/**
 * Ligne résumé 56 px : statut (pastille + libellé) | → étape réellement
 * rejointe | « Modifier » seulement si un choix existe (2+ étapes visibles).
 * Une seule étape visible = texte statique, aucun select.
 */
function StageSummaryRow({
  stages,
  statusColors,
  canManage,
  valueFor,
  save,
  scopeAccountId,
  status,
}: SharedProps & { scopeAccountId: string | null; status: OrderStatusApi }) {
  const { t } = useI18n()
  const stageLabel = useStageLabel()
  const [editing, setEditing] = useState(false)

  const explicitId = valueFor(scopeAccountId, status, null) || null
  const inheritedId = scopeAccountId ? valueFor(null, status, null) || null : null
  const resulting = resultingStage(stages, status, explicitId, inheritedId)
  const defaultStage = defaultStageForStatus(stages, status)
  const options = visibleStagesForStatus(stages, status)
  const choice = hasStageChoice(stages, status)
  const emptyOptionLabel =
    scopeAccountId === null
      ? defaultStage
        ? `${stageLabel(defaultStage)} ${t('settings.carrierStages.defaultSuffix')}`
        : t('settings.carrierStages.defaultOption')
      : t('settings.carrierStages.inheritOption')

  return (
    <div className="flex h-14 items-center gap-3 border-b border-neutral-100 px-3 last:border-b-0 dark:border-white/[0.06]">
      <span className="flex shrink-0 items-center gap-2">
        <span
          className="size-2 shrink-0 rounded-full"
          style={{ backgroundColor: statusColors[status] ?? resulting?.color ?? '#a3a3a3' }}
        />
        <span className="whitespace-nowrap text-[13px] font-medium text-neutral-800 dark:text-neutral-100">
          {t(statusLabelKey(status))}
        </span>
      </span>
      <span className="min-w-0 flex-1 whitespace-nowrap text-[13px] text-neutral-500 dark:text-neutral-400">
        {resulting ? (
          <>→ {stageLabel(resulting)}</>
        ) : (
          t('settings.carrierStages.noStage')
        )}
      </span>
      {editing && choice ? (
        <span className="flex shrink-0 items-center gap-1.5">
          <select
            className={SELECT_CLASS}
            disabled={!canManage}
            value={explicitId ?? ''}
            onChange={(event) => {
              void save(scopeAccountId, status, null, event.target.value || null)
              setEditing(false)
            }}
          >
            <option value="">{emptyOptionLabel}</option>
            {options.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stageLabel(stage)}
              </option>
            ))}
          </select>
          <IconButton
            type="button"
            variant="ghost"
            size="icon-sm"
            icon={<X className="size-4" />}
            label={t('common.cancel')}
            onClick={() => setEditing(false)}
          />
        </span>
      ) : choice ? (
        <>
          {canManage ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="shrink-0"
              onClick={() => setEditing(true)}
            >
              {t('settings.carrierStages.edit')}
            </Button>
          ) : null}
        </>
      ) : resulting ? (
        <span className="shrink-0 whitespace-nowrap text-[12px] text-neutral-400 dark:text-neutral-500">
          {t('settings.carrierStages.onlyStage')}
        </span>
      ) : null}
    </div>
  )
}

/** Bloc repliable d’un compte : seules les exceptions, « Ajouter une exception ». */
function AccountSection({
  account,
  mappings,
  ...shared
}: SharedProps & { account: CarrierMappingAccount; mappings: CarrierStageMapping[] }) {
  const { t } = useI18n()
  const stageLabel = useStageLabel()
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [newStatus, setNewStatus] = useState<OrderStatusApi>('SHIPPED')
  const [newStageId, setNewStageId] = useState('')
  const [rawDraft, setRawDraft] = useState('')
  const [rawStatusChoice, setRawStatusChoice] = useState<OrderStatusApi>('DELIVERY_FAILED')
  const [rawStageChoice, setRawStageChoice] = useState('')

  const { stages, canManage, valueFor, save } = shared
  const stageNameById = (stageId: string) => {
    const stage = stages.find((row) => row.id === stageId)
    return stage ? stageLabel(stage) : t('settings.carrierStages.deletedStage')
  }
  const overrides = CARRIER_STATUSES.filter((status) => valueFor(account.id, status, null))
  const addableStatuses = CARRIER_STATUSES.filter(
    (status) => !valueFor(account.id, status, null) && hasStageChoice(stages, status),
  )
  const rawMappings = mappings.filter((row) => row.accountId === account.id && row.rawStatus !== null)
  const rawStageOptions = visibleStagesForStatus(stages, rawStatusChoice)
  const newStageOptions = visibleStagesForStatus(stages, newStatus)

  return (
    <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#242424]">
      <Button
        type="button"
        variant="ghost"
        className="flex h-auto w-full items-center justify-between rounded-none px-5 py-3.5 text-left hover:bg-neutral-50 dark:hover:bg-white/[0.03]"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span>
          <span className="block text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
            {t('settings.carrierStages.mappingTitle', { account: account.label })}
          </span>
          <span className="mt-0.5 block text-[12px] font-normal text-neutral-500">
            {overrides.length > 0
              ? t('settings.carrierStages.exceptionsCount', { count: overrides.length })
              : t('settings.carrierStages.inheritsDefault')}
          </span>
        </span>
        <ChevronDown
          className={cn('size-4 shrink-0 text-neutral-400 transition-transform', !open && '-rotate-90')}
        />
      </Button>

      <Collapsible open={open}>
        <CollapsibleContent>
          <div className="border-t border-neutral-100 dark:border-white/[0.06]">
            <p className="px-5 pt-3 text-[12px] text-neutral-500">{t('settings.carrierStages.mappingHelp')}</p>
            {overrides.length > 0 ? (
              <div className="px-2 py-1">
                {overrides.map((status) => (
                  <StageSummaryRow
                    key={status}
                    {...shared}
                    scopeAccountId={account.id}
                    status={status}
                  />
                ))}
              </div>
            ) : (
              <p className="px-5 py-3 text-[13px] text-neutral-500">{t('settings.carrierStages.noExceptions')}</p>
            )}

            {canManage && addableStatuses.length > 0 ? (
              adding ? (
                <div className="flex flex-wrap items-end gap-2 px-5 pb-4 pt-1">
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-500">
                      {t('settings.carrierStages.exceptionStatus')}
                    </span>
                    <select
                      className={SELECT_CLASS}
                      value={newStatus}
                      onChange={(event) => {
                        setNewStatus(event.target.value as OrderStatusApi)
                        setNewStageId('')
                      }}
                    >
                      {addableStatuses.map((status) => (
                        <option key={status} value={status}>
                          {t(statusLabelKey(status))}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-500">
                      {t('settings.carrierStages.stage')}
                    </span>
                    <select
                      className={SELECT_CLASS}
                      value={newStageId}
                      onChange={(event) => setNewStageId(event.target.value)}
                    >
                      <option value="">{t('settings.carrierStages.choose')}</option>
                      {newStageOptions.map((stage) => (
                        <option key={stage.id} value={stage.id}>
                          {stageLabel(stage)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!newStageId}
                    onClick={() => {
                      void save(account.id, newStatus, null, newStageId).then(() => {
                        setAdding(false)
                        setNewStageId('')
                      })
                    }}
                  >
                    {t('settings.carrierStages.add')}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(false)}>
                    {t('common.cancel')}
                  </Button>
                </div>
              ) : (
                <div className="px-5 pb-4 pt-1">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setAdding(true)}>
                    <Plus className="size-3.5" />
                    {t('settings.carrierStages.addException')}
                  </Button>
                </div>
              )
            ) : null}

            <div className="border-t border-neutral-100 px-5 py-4 dark:border-white/[0.06]">
              <h3 className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
                {t('settings.carrierStages.advancedTitle')}
              </h3>
              <p className="mt-0.5 text-[12px] text-neutral-500">{t('settings.carrierStages.advancedHelp')}</p>
              {rawMappings.length > 0 ? (
                <ul className="mt-3 space-y-1.5">
                  {rawMappings.map((row) => (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-neutral-50 px-3 py-2 text-[12.5px] dark:bg-white/[0.04]"
                    >
                      <span className="text-neutral-700 dark:text-neutral-200">
                        <code className="rounded bg-neutral-200/70 px-1 py-0.5 text-[11.5px] dark:bg-white/10">
                          {row.rawStatus}
                        </code>{' '}
                        → {stageNameById(row.stageId)}
                      </span>
                      {canManage ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-red-600 hover:text-red-700 dark:text-red-300"
                          onClick={() => void save(account.id, row.globalStatus, row.rawStatus, null)}
                        >
                          {t('common.delete')}
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {canManage ? (
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-500">{t('settings.carrierStages.rawStatus')}</span>
                    <input
                      value={rawDraft}
                      onChange={(event) => setRawDraft(event.target.value)}
                      placeholder="on_hold"
                      className={cn(SELECT_CLASS, 'min-w-0 w-36')}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-500">{t('settings.carrierStages.globalStatus')}</span>
                    <select
                      className={cn(SELECT_CLASS, 'min-w-[180px]')}
                      value={rawStatusChoice}
                      onChange={(event) => {
                        setRawStatusChoice(event.target.value as OrderStatusApi)
                        setRawStageChoice('')
                      }}
                    >
                      {CARRIER_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {t(statusLabelKey(status))}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-medium text-neutral-500">{t('settings.carrierStages.stage')}</span>
                    <select
                      className={cn(SELECT_CLASS, 'min-w-[180px]')}
                      value={rawStageChoice}
                      onChange={(event) => setRawStageChoice(event.target.value)}
                    >
                      <option value="">{t('settings.carrierStages.choose')}</option>
                      {rawStageOptions.map((stage) => (
                        <option key={stage.id} value={stage.id}>
                          {stageLabel(stage)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!rawDraft.trim() || !rawStageChoice}
                    onClick={() => {
                      void save(account.id, rawStatusChoice, rawDraft.trim(), rawStageChoice).then(() => {
                        setRawDraft('')
                        setRawStageChoice('')
                      })
                    }}
                  >
                    {t('settings.carrierStages.add')}
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </section>
  )
}
