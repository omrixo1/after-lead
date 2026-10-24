import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Loader2, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  getAiModels,
  getAiSettings,
  getAiUsage,
  listAiTenants,
  testAiConnection,
  updateAiSettings,
  updateAiTenant,
  type AiProviderId,
  type AiSettingsView,
} from '@/lib/admin-ai-api'
function formatDate(value: string | Date) {
  const d = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('fr-TN', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

const cardClass = 'gap-0 py-0'

function ToggleRow({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: string
  description?: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-border/60 px-3 py-2.5">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>
        ) : null}
      </span>
      <input
        type="checkbox"
        className="mt-1 size-4 accent-[var(--brand-orange,#f97316)]"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  )
}

export function AiPage() {
  const { token } = useAuth()
  const qc = useQueryClient()
  const settingsQ = useQuery({
    queryKey: ['platform-ai-settings', token],
    enabled: Boolean(token),
    queryFn: () => getAiSettings(token!),
  })
  const usageQ = useQuery({
    queryKey: ['platform-ai-usage-full', token],
    enabled: Boolean(token),
    queryFn: () => getAiUsage(token!),
    staleTime: 30_000,
  })
  const tenantsQ = useQuery({
    queryKey: ['platform-ai-tenants', token],
    enabled: Boolean(token),
    queryFn: () => listAiTenants(token!),
  })

  const [draft, setDraft] = useState<AiSettingsView | null>(null)
  const [primaryKey, setPrimaryKey] = useState('')
  const [fallbackKey, setFallbackKey] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (settingsQ.data) {
      setDraft(settingsQ.data)
      setModels(settingsQ.data.lastTest.models ?? [])
    }
  }, [settingsQ.data])

  const providerOptions = draft?.providers ?? []

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!token || !draft) throw new Error('Non prêt')
      const body: Record<string, unknown> = {
        enabled: draft.enabled,
        featureAssistant: draft.features.assistant,
        featureBuilder: draft.features.builder,
        featureInsights: draft.features.insights,
        primaryProvider: draft.primary.provider,
        primaryModel: draft.primary.model,
        temperature: draft.primary.temperature,
        maxOutputTokens: draft.primary.maxOutputTokens,
        fallbackProvider: draft.fallback.provider,
        fallbackModel: draft.fallback.model,
      }
      if (primaryKey.trim()) body.primaryApiKey = primaryKey.trim()
      if (fallbackKey.trim()) body.fallbackApiKey = fallbackKey.trim()
      return updateAiSettings(token, body)
    },
    onSuccess: (data) => {
      setDraft(data)
      setPrimaryKey('')
      setFallbackKey('')
      setMsg('Configuration enregistrée.')
      setErr(null)
      void qc.invalidateQueries({ queryKey: ['platform-ai-settings'] })
    },
    onError: (e: Error) => {
      setErr(e.message)
      setMsg(null)
    },
  })

  const testMut = useMutation({
    mutationFn: () => testAiConnection(token!),
    onSuccess: (r) => {
      setMsg(r.message)
      setErr(r.ok ? null : r.message)
      setModels(r.models)
      void qc.invalidateQueries({ queryKey: ['platform-ai-settings'] })
    },
    onError: (e: Error) => setErr(e.message),
  })

  const loadModelsMut = useMutation({
    mutationFn: () => getAiModels(token!),
    onSuccess: (r) => setModels(r.models),
    onError: (e: Error) => setErr(e.message),
  })

  const tenantMut = useMutation({
    mutationFn: (args: { tenantId: string; body: Record<string, unknown> }) =>
      updateAiTenant(token!, args.tenantId, args.body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['platform-ai-tenants'] })
      void qc.invalidateQueries({ queryKey: ['platform-ai-usage-full'] })
    },
  })

  const defaultModels = useMemo(() => {
    const p = providerOptions.find((x) => x.id === draft?.primary.provider)
    return p?.defaultModels ?? []
  }, [providerOptions, draft?.primary.provider])

  const modelChoices = models.length ? models : defaultModels

  if (!draft && settingsQ.isLoading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Chargement config IA…
      </p>
    )
  }

  if (!draft) {
    return (
      <p className="text-sm text-destructive" role="alert">
        {(settingsQ.error as Error)?.message ?? 'Impossible de charger la config IA.'}
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            <Sparkles className="size-5 text-[var(--brand-orange,#f97316)]" />
            IA
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Fournisseur, clés chiffrées, activation et quotas — SUPER_ADMIN uniquement pour les
            secrets.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={testMut.isPending}
            onClick={() => testMut.mutate()}
          >
            {testMut.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Tester la connexion
          </Button>
          <Button
            type="button"
            disabled={saveMut.isPending}
            onClick={() => saveMut.mutate()}
          >
            {saveMut.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Enregistrer
          </Button>
        </div>
      </div>

      {msg ? (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-200">
          {msg}
        </p>
      ) : null}
      {err ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {err}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className={cardClass}>
          <CardHeader className="border-b border-border/60 pb-3 pt-4">
            <CardTitle>Activation</CardTitle>
            <CardDescription>
              Désactivé = tous les points d’entrée IA masqués côté marchand (« bientôt disponible »).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 py-4">
            <ToggleRow
              label="IA activée"
              description="Interrupteur global plateforme"
              checked={draft.enabled}
              onChange={(v) => setDraft({ ...draft, enabled: v })}
            />
            <ToggleRow
              label="Assistant"
              checked={draft.features.assistant}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  features: { ...draft.features, assistant: v },
                })
              }
            />
            <ToggleRow
              label="Builder"
              checked={draft.features.builder}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  features: { ...draft.features, builder: v },
                })
              }
            />
            <ToggleRow
              label="Insights"
              checked={draft.features.insights}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  features: { ...draft.features, insights: v },
                })
              }
            />
          </CardContent>
        </Card>

        <Card className={cardClass}>
          <CardHeader className="border-b border-border/60 pb-3 pt-4">
            <CardTitle>Fournisseur & modèle</CardTitle>
            <CardDescription>
              Clé API write-only (AES-256-GCM)
              {draft.primary.usingEnvBootstrap ? ' — bootstrap env local actif' : ''}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 py-4">
            <label className="block space-y-1 text-sm">
              <span className="text-muted-foreground">Fournisseur</span>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={draft.primary.provider}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    primary: {
                      ...draft.primary,
                      provider: e.target.value as AiProviderId,
                    },
                  })
                }
              >
                {providerOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-sm">
              <span className="text-muted-foreground">
                Clé API {draft.primary.apiKeyMasked ? `(${draft.primary.apiKeyMasked})` : ''}
              </span>
              <Input
                type="password"
                autoComplete="off"
                placeholder={draft.primary.hasApiKey ? '•••••••• (inchangée si vide)' : 'sk-…'}
                value={primaryKey}
                onChange={(e) => setPrimaryKey(e.target.value)}
              />
            </label>

            <div className="flex flex-wrap items-end gap-2">
              <label className="block min-w-[12rem] flex-1 space-y-1 text-sm">
                <span className="text-muted-foreground">Modèle</span>
                <select
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={draft.primary.model}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      primary: { ...draft.primary, model: e.target.value },
                    })
                  }
                >
                  {[draft.primary.model, ...modelChoices.filter((m) => m !== draft.primary.model)].map(
                    (m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loadModelsMut.isPending}
                onClick={() => loadModelsMut.mutate()}
              >
                Charger modèles
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1 text-sm">
                <span className="text-muted-foreground">Temperature</span>
                <Input
                  type="number"
                  step="0.1"
                  min={0}
                  max={2}
                  value={draft.primary.temperature}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      primary: {
                        ...draft.primary,
                        temperature: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="text-muted-foreground">Max tokens</span>
                <Input
                  type="number"
                  min={256}
                  max={16384}
                  value={draft.primary.maxOutputTokens}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      primary: {
                        ...draft.primary,
                        maxOutputTokens: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
            </div>

            {draft.lastTest.at ? (
              <p className="text-xs text-muted-foreground">
                Dernier test :{' '}
                <Badge variant={draft.lastTest.ok ? 'default' : 'destructive'}>
                  {draft.lastTest.ok ? 'OK' : 'Échec'}
                </Badge>{' '}
                {formatDate(draft.lastTest.at)} — {draft.lastTest.message}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">Aucun test de connexion encore.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className={cardClass}>
        <CardHeader className="border-b border-border/60 pb-3 pt-4">
          <CardTitle>Secours (fallback)</CardTitle>
          <CardDescription>
            Utilisé si le fournisseur primaire échoue ou timeout.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 py-4 sm:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span className="text-muted-foreground">Fournisseur</span>
            <select
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={draft.fallback.provider ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  fallback: {
                    ...draft.fallback,
                    provider: (e.target.value || null) as AiProviderId | null,
                  },
                })
              }
            >
              <option value="">Aucun</option>
              {providerOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-muted-foreground">
              Clé {draft.fallback.apiKeyMasked ? `(${draft.fallback.apiKeyMasked})` : ''}
            </span>
            <Input
              type="password"
              autoComplete="off"
              placeholder="Optionnel"
              value={fallbackKey}
              onChange={(e) => setFallbackKey(e.target.value)}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-muted-foreground">Modèle</span>
            <Input
              value={draft.fallback.model ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  fallback: { ...draft.fallback, model: e.target.value || null },
                })
              }
              placeholder="ex. gpt-4o-mini"
            />
          </label>
        </CardContent>
      </Card>

      <Card className={cardClass}>
        <CardHeader className="border-b border-border/60 pb-3 pt-4">
          <CardTitle>Quotas & coûts (mois)</CardTitle>
          <CardDescription>
            Tokens, requêtes, coût estimé — alertes à 80 % / 100 %.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 py-4">
          {usageQ.data ? (
            <>
              <div className="grid gap-3 sm:grid-cols-4">
                <Metric label="Messages" value={String(usageQ.data.totals.messages)} />
                <Metric
                  label="Tokens in"
                  value={usageQ.data.totals.inputTokens.toLocaleString('fr-TN')}
                />
                <Metric
                  label="Tokens out"
                  value={usageQ.data.totals.outputTokens.toLocaleString('fr-TN')}
                />
                <Metric
                  label="Coût estimé"
                  value={`$${usageQ.data.totals.estimatedCostUsd.toFixed(4)}`}
                />
              </div>
              {usageQ.data.alerts.length ? (
                <div className="flex flex-wrap gap-2">
                  {usageQ.data.alerts.map((a) => (
                    <Badge
                      key={a.tenantId}
                      variant={a.alertLevel === 'exceeded' ? 'destructive' : 'secondary'}
                    >
                      <AlertTriangle className="me-1 size-3" />
                      {a.name} — {a.alertLevel === 'exceeded' ? '100 %' : '80 %'}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Aucune alerte quota ce mois.</p>
              )}
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tenant</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Messages</TableHead>
                    <TableHead>Tokens</TableHead>
                    <TableHead>Coût</TableHead>
                    <TableHead>Alerte</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {usageQ.data.tenants.map((t) => (
                    <TableRow key={t.tenantId}>
                      <TableCell className="font-medium">{t.name}</TableCell>
                      <TableCell>{t.plan}</TableCell>
                      <TableCell className="tabular-nums">
                        {t.messages}/{t.messagesLimit}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {t.tokens.toLocaleString('fr-TN')}/{t.tokensLimit.toLocaleString('fr-TN')}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        ${t.estimatedCostUsd.toFixed(4)}
                      </TableCell>
                      <TableCell>
                        {t.alertLevel === 'ok' ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <Badge variant={t.alertLevel === 'exceeded' ? 'destructive' : 'secondary'}>
                            {t.alertLevel}
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Chargement usage…</p>
          )}
        </CardContent>
      </Card>

      <Card className={cardClass}>
        <CardHeader className="border-b border-border/60 pb-3 pt-4">
          <CardTitle>Overrides par tenant</CardTitle>
          <CardDescription>Activation et quotas mensuels custom.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tenant</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>IA</TableHead>
                <TableHead>Quota msg</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(tenantsQ.data ?? []).map((t) => (
                <TableRow key={t.tenantId}>
                  <TableCell className="font-medium">{t.name}</TableCell>
                  <TableCell>
                    <select
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      value={t.plan}
                      onChange={(e) =>
                        tenantMut.mutate({
                          tenantId: t.tenantId,
                          body: { aiPlan: e.target.value },
                        })
                      }
                    >
                      {['FREE', 'GROWTH', 'SCALE'].map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </TableCell>
                  <TableCell>
                    <select
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      value={
                        t.override?.enabled === true
                          ? 'on'
                          : t.override?.enabled === false
                            ? 'off'
                            : 'inherit'
                      }
                      onChange={(e) => {
                        const v = e.target.value
                        tenantMut.mutate({
                          tenantId: t.tenantId,
                          body: {
                            enabled: v === 'inherit' ? null : v === 'on',
                          },
                        })
                      }}
                    >
                      <option value="inherit">Hérite</option>
                      <option value="on">Activé</option>
                      <option value="off">Désactivé</option>
                    </select>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {t.override?.monthlyMessageQuota ?? t.planLimits.messages}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const raw = window.prompt(
                          'Quota messages mensuel (vide = plan)',
                          String(t.override?.monthlyMessageQuota ?? ''),
                        )
                        if (raw === null) return
                        tenantMut.mutate({
                          tenantId: t.tenantId,
                          body: {
                            monthlyMessageQuota: raw.trim() ? Number(raw) : null,
                          },
                        })
                      }}
                    >
                      Quota…
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/60 px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
    </div>
  )
}
