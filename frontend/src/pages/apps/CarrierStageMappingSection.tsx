import { useEffect, useMemo, useState } from 'react'

import {
  fetchCarrierStageMappings,
  putCarrierStageMapping,
  type CarrierStageMapping,
} from '@/lib/carrier-stage-mapping-api'
import type { OrderStatusApi } from '@/lib/orders-api'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import { cn } from '@/lib/utils'

/** Statuts normalisés productibles par un transporteur (libellés demandés). */
const CARRIER_STATUS_LABELS: Array<{ status: OrderStatusApi; label: string }> = [
  { status: 'AT_FULFILLMENT', label: 'Envoyée au fulfillment' },
  { status: 'SHIPPED', label: 'Expédiée' },
  { status: 'OUT_FOR_DELIVERY', label: 'En livraison' },
  { status: 'DELIVERY_FAILED', label: 'Échec livraison' },
  { status: 'DELIVERED', label: 'Livrée' },
  { status: 'PAID', label: 'Payée' },
  { status: 'RETURN_IN_TRANSIT', label: 'Retour en cours' },
  { status: 'RETURNED', label: 'Retournée' },
  { status: 'CANCELLED', label: 'Annulée' },
]

const SELECT_CLASS =
  'h-9 w-full max-w-56 rounded-lg border border-neutral-200 bg-white px-2 text-[13px] text-neutral-800 outline-none focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/10 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:focus:ring-white/15'

type Props = {
  token: string
  /** Compte transporteur concerné (null = seulement le bloc « par défaut »). */
  accountId: string | null
  accountLabel: string
  canManage: boolean
}

/**
 * « Correspondance des étapes » : le mapping brut → statut global reste fixe
 * par provider ; ici le marchand choisit l’étape visible cible par statut
 * normalisé (défaut toutes sociétés, surchargeable par compte) et, en avancé,
 * par statut brut précis.
 */
export function CarrierStageMappingSection({ token, accountId, accountLabel, canManage }: Props) {
  const [mappings, setMappings] = useState<CarrierStageMapping[]>([])
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [error, setError] = useState<string | null>(null)
  const [rawDraft, setRawDraft] = useState('')
  const [rawStatusChoice, setRawStatusChoice] = useState<OrderStatusApi>('DELIVERY_FAILED')
  const [rawStageChoice, setRawStageChoice] = useState('')

  useEffect(() => {
    let cancelled = false
    void Promise.all([fetchCarrierStageMappings(token), fetchWorkflow(token)])
      .then(([mappingData, workflow]) => {
        if (cancelled) return
        setMappings(mappingData.items)
        setStages(workflow.stages.filter((stage) => stage.enabled))
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  const stagesByStatus = useMemo(() => {
    const map = new Map<OrderStatusApi, WorkflowStage[]>()
    for (const stage of [...stages].sort((a, b) => a.position - b.position)) {
      const list = map.get(stage.globalStatus) ?? []
      list.push(stage)
      map.set(stage.globalStatus, list)
    }
    return map
  }, [stages])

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
      setError(err instanceof Error ? err.message : 'Erreur')
    }
  }

  function renderRows(scopeAccountId: string | null, emptyLabel: string) {
    return CARRIER_STATUS_LABELS.map(({ status, label }) => {
      const options = stagesByStatus.get(status) ?? []
      return (
        <div
          key={status}
          className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 py-2 last:border-0 dark:border-white/[0.06]"
        >
          <span className="text-[13px] text-neutral-700 dark:text-neutral-200">{label}</span>
          <select
            className={SELECT_CLASS}
            disabled={!canManage}
            value={valueFor(scopeAccountId, status, null)}
            onChange={(event) =>
              void save(scopeAccountId, status, null, event.target.value || null)
            }
          >
            <option value="">{emptyLabel}</option>
            {options.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </select>
        </div>
      )
    })
  }

  const rawMappings = mappings.filter((row) => row.accountId === accountId && row.rawStatus !== null)
  const rawStageOptions = stagesByStatus.get(rawStatusChoice) ?? []

  return (
    <div className="mt-4 space-y-4">
      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#242424]">
        <div className="border-b border-neutral-100 px-5 py-3.5 dark:border-white/[0.06]">
          <h2 className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
            Étape par défaut pour toutes les sociétés de livraison
          </h2>
          <p className="mt-0.5 text-[12px] text-neutral-500">
            Appliquée à tous les transporteurs, sauf surcharge dans le compte ci-dessous. Le statut
            du transporteur est d’abord converti en statut global (correspondance fixe du
            fournisseur), puis la commande rejoint l’étape choisie ici.
          </p>
        </div>
        <div className="px-5 py-2">{renderRows(null, 'Étape par défaut du statut')}</div>
      </div>

      {accountId ? (
      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#242424]">
        <div className="border-b border-neutral-100 px-5 py-3.5 dark:border-white/[0.06]">
          <h2 className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
            Correspondance des étapes — {accountLabel}
          </h2>
          <p className="mt-0.5 text-[12px] text-neutral-500">
            Une ligne par statut que {accountLabel} peut produire. « Hériter » laisse s’appliquer le
            défaut ci-dessus, sinon l’étape par défaut du statut.
          </p>
        </div>
        <div className="px-5 py-2">{renderRows(accountId, 'Hériter du défaut')}</div>

        <div className="border-t border-neutral-100 px-5 py-4 dark:border-white/[0.06]">
          <h3 className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
            Avancé : statut brut précis
          </h3>
          <p className="mt-0.5 text-[12px] text-neutral-500">
            Ex. « on_hold » (échec livraison chez Shipper) vers une étape précise du même statut
            global. Prioritaire sur la ligne du statut ci-dessus.
          </p>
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
                    → {stages.find((stage) => stage.id === row.stageId)?.name ?? 'Étape supprimée'}
                  </span>
                  {canManage ? (
                    <button
                      type="button"
                      className="text-red-600 hover:underline dark:text-red-300"
                      onClick={() => void save(accountId, row.globalStatus, row.rawStatus, null)}
                    >
                      Supprimer
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {canManage ? (
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-medium text-neutral-500">Statut brut</span>
                <input
                  value={rawDraft}
                  onChange={(event) => setRawDraft(event.target.value)}
                  placeholder="on_hold"
                  className={cn(SELECT_CLASS, 'w-36')}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-medium text-neutral-500">Statut global</span>
                <select
                  className={cn(SELECT_CLASS, 'w-44')}
                  value={rawStatusChoice}
                  onChange={(event) => {
                    setRawStatusChoice(event.target.value as OrderStatusApi)
                    setRawStageChoice('')
                  }}
                >
                  {CARRIER_STATUS_LABELS.map(({ status, label }) => (
                    <option key={status} value={status}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-medium text-neutral-500">Étape</span>
                <select
                  className={cn(SELECT_CLASS, 'w-44')}
                  value={rawStageChoice}
                  onChange={(event) => setRawStageChoice(event.target.value)}
                >
                  <option value="">Choisir…</option>
                  {rawStageOptions.map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={!rawDraft.trim() || !rawStageChoice}
                className="h-9 rounded-lg bg-primary px-3 text-[13px] font-medium text-white hover:bg-[#e24e2a] disabled:opacity-40"
                onClick={() => {
                  void save(accountId, rawStatusChoice, rawDraft.trim(), rawStageChoice).then(() => {
                    setRawDraft('')
                    setRawStageChoice('')
                  })
                }}
              >
                Ajouter
              </button>
            </div>
          ) : null}
        </div>
      </div>
      ) : null}
    </div>
  )
}
