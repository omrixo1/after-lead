import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { Button } from '@afterlead/ui'
import { useAuth } from '@/auth/auth-context'
import {
  fetchUpsellRules,
  publishUpsellRules,
  type UpsellRules,
} from '@/lib/upsell-points-api'
import { cn } from '@/lib/utils'
import {
  SettingsField,
  SettingsSection,
  sx,
} from '@/pages/settings/settings-ui'

export function UpsellPointsSettingsSection({ canManage }: { canManage: boolean }) {
  const { token } = useAuth()
  const [rules, setRules] = useState<UpsellRules | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!token || !canManage) return
    fetchUpsellRules(token)
      .then((r) => setRules(r.active))
      .catch((e: Error) => setErr(e.message))
  }, [token, canManage])

  if (!canManage) return null

  return (
    <SettingsSection
      title="Points & primes"
      description="Points automatiques sur upsell / cross-sell / montée en gamme. Versionnés à la confirmation."
    >
      {err ? <p className="text-sm text-red-600">{err}</p> : null}
      {msg ? <p className="text-sm text-emerald-700">{msg}</p> : null}
      {!rules ? (
        <p className="flex items-center gap-2 text-sm text-neutral-500">
          <Loader2 className="size-4 animate-spin" /> Chargement…
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <SettingsField label="Points par TND de valeur ajoutée">
            <input
              type="number"
              step="0.01"
              min={0}
              className={sx.control}
              value={rules.pointsPerTndAdded}
              onChange={(e) =>
                setRules({ ...rules, pointsPerTndAdded: Number(e.target.value) || 0 })
              }
            />
          </SettingsField>
          <SettingsField label="1 point = ? TND (conversion paie)">
            <input
              type="number"
              step="0.01"
              min={0}
              className={sx.control}
              value={rules.tndPerPoint}
              onChange={(e) =>
                setRules({ ...rules, tndPerPoint: Number(e.target.value) || 0 })
              }
            />
          </SettingsField>
          <SettingsField label="Points fixes — upsell quantité">
            <input
              type="number"
              min={0}
              className={sx.control}
              value={rules.fixedPointsQuantityUpsell}
              onChange={(e) =>
                setRules({
                  ...rules,
                  fixedPointsQuantityUpsell: Number(e.target.value) || 0,
                })
              }
            />
          </SettingsField>
          <SettingsField label="Points fixes — cross-sell">
            <input
              type="number"
              min={0}
              className={sx.control}
              value={rules.fixedPointsCrossSell}
              onChange={(e) =>
                setRules({
                  ...rules,
                  fixedPointsCrossSell: Number(e.target.value) || 0,
                })
              }
            />
          </SettingsField>
          <SettingsField label="Points fixes — montée en gamme">
            <input
              type="number"
              min={0}
              className={sx.control}
              value={rules.fixedPointsUpgrade}
              onChange={(e) =>
                setRules({
                  ...rules,
                  fixedPointsUpgrade: Number(e.target.value) || 0,
                })
              }
            />
          </SettingsField>
          <SettingsField label="Validation des points">
            <select
              className={sx.control}
              value={rules.validateOn}
              onChange={(e) =>
                setRules({
                  ...rules,
                  validateOn: e.target.value as UpsellRules['validateOn'],
                })
              }
            >
              <option value="DELIVERED">À la livraison</option>
              <option value="COD_COLLECTED">À l’encaissement COD</option>
            </select>
          </SettingsField>
          <SettingsField label="Plafond journalier (vide = ∞)">
            <input
              type="number"
              min={1}
              className={sx.control}
              value={rules.dailyCap ?? ''}
              placeholder="Illimité"
              onChange={(e) =>
                setRules({
                  ...rules,
                  dailyCap: e.target.value.trim() ? Number(e.target.value) : null,
                })
              }
            />
          </SettingsField>
          <SettingsField label="Plafond mensuel (vide = ∞)">
            <input
              type="number"
              min={1}
              className={sx.control}
              value={rules.monthlyCap ?? ''}
              placeholder="Illimité"
              onChange={(e) =>
                setRules({
                  ...rules,
                  monthlyCap: e.target.value.trim() ? Number(e.target.value) : null,
                })
              }
            />
          </SettingsField>
          <div className="sm:col-span-2 space-y-2">
            <SettingsField label="Bonus produit (SKU → points)">
              <div className="space-y-2">
                {(rules.productBonuses ?? []).map((b, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <input
                      className={sx.control}
                      placeholder="SKU"
                      value={b.sku ?? ''}
                      onChange={(e) => {
                        const next = [...rules.productBonuses]
                        next[i] = { ...next[i], sku: e.target.value }
                        setRules({ ...rules, productBonuses: next })
                      }}
                    />
                    <input
                      type="number"
                      min={0}
                      className={cn(sx.control, 'w-28')}
                      placeholder="Points"
                      value={b.points}
                      onChange={(e) => {
                        const next = [...rules.productBonuses]
                        next[i] = { ...next[i], points: Number(e.target.value) || 0 }
                        setRules({ ...rules, productBonuses: next })
                      }}
                    />
                    <button
                      type="button"
                      className="text-[12px] text-red-600 underline"
                      onClick={() =>
                        setRules({
                          ...rules,
                          productBonuses: rules.productBonuses.filter((_, j) => j !== i),
                        })
                      }
                    >
                      Retirer
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="text-[13px] font-medium text-neutral-600 underline-offset-2 hover:underline"
                  onClick={() =>
                    setRules({
                      ...rules,
                      productBonuses: [...rules.productBonuses, { sku: '', points: 0 }],
                    })
                  }
                >
                  + Bonus produit
                </button>
              </div>
            </SettingsField>
          </div>
          <div className="sm:col-span-2">
            <Button
              type="button"
              disabled={busy || !token}
              onClick={() => {
                if (!token || !rules) return
                setBusy(true)
                setMsg(null)
                setErr(null)
                publishUpsellRules(token, {
                  pointsPerTndAdded: rules.pointsPerTndAdded,
                  fixedPointsQuantityUpsell: rules.fixedPointsQuantityUpsell,
                  fixedPointsCrossSell: rules.fixedPointsCrossSell,
                  fixedPointsUpgrade: rules.fixedPointsUpgrade,
                  dailyCap: rules.dailyCap,
                  monthlyCap: rules.monthlyCap,
                  tndPerPoint: rules.tndPerPoint,
                  validateOn: rules.validateOn,
                  productBonuses: rules.productBonuses,
                })
                  .then((r) => {
                    setRules(r)
                    setMsg('Nouvelle version des règles publiée.')
                  })
                  .catch((e: Error) => setErr(e.message))
                  .finally(() => setBusy(false))
              }}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              Publier une nouvelle version
            </Button>
          </div>
        </div>
      )}
    </SettingsSection>
  )
}
