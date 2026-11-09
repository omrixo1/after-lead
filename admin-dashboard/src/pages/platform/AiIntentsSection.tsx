import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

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
  listAiIntents,
  listAiUnmatched,
  patchAiIntent,
  type AiIntentAdminRow,
} from '@/lib/admin-ai-api'

export function AiIntentsSection() {
  const { token } = useAuth()
  const qc = useQueryClient()
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<AiIntentAdminRow | null>(null)
  const [answerFr, setAnswerFr] = useState('')
  const [patternsFr, setPatternsFr] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const intentsQ = useQuery({
    queryKey: ['platform-ai-intents', token],
    enabled: Boolean(token),
    queryFn: () => listAiIntents(token!),
  })
  const unmatchedQ = useQuery({
    queryKey: ['platform-ai-unmatched', token],
    enabled: Boolean(token),
    queryFn: () => listAiUnmatched(token!, 40),
  })

  const saveM = useMutation({
    mutationFn: async () => {
      if (!token || !editing) return
      const patterns = patternsFr
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
      return patchAiIntent(token, editing.id, {
        enabled: editing.enabled,
        patterns: { fr: patterns },
        answer: { fr: answerFr },
      })
    },
    onSuccess: async () => {
      setMsg('Intent enregistré')
      setErr(null)
      setEditing(null)
      await qc.invalidateQueries({ queryKey: ['platform-ai-intents'] })
    },
    onError: (e: Error) => {
      setErr(e.message || 'Erreur')
      setMsg(null)
    },
  })

  const toggleM = useMutation({
    mutationFn: async (row: AiIntentAdminRow) => {
      if (!token) return
      return patchAiIntent(token, row.id, { enabled: !row.enabled })
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['platform-ai-intents'] })
    },
  })

  const filtered = useMemo(() => {
    const rows = intentsQ.data?.intents ?? []
    const needle = q.trim().toLowerCase()
    if (!needle) return rows
    return rows.filter(
      (r) =>
        r.id.includes(needle) ||
        r.category.includes(needle) ||
        r.scope.includes(needle),
    )
  }, [intentsQ.data, q])

  const openEdit = (row: AiIntentAdminRow) => {
    setEditing(row)
    setAnswerFr(row.answer?.fr ?? row.template?.fr ?? '')
    setPatternsFr((row.patterns?.fr ?? []).join('\n'))
    setMsg(null)
    setErr(null)
  }

  return (
    <div className="space-y-4">
      <Card className="gap-0 py-0">
        <CardHeader className="border-b border-border/60 px-4 py-3">
          <CardTitle className="text-base">Intents fast-path</CardTitle>
          <CardDescription>
            Bibliothèque {intentsQ.data?.version ?? '…'} · seuil{' '}
            {intentsQ.data?.matchThreshold ?? '—'} · fallback{' '}
            {intentsQ.data
              ? `${Math.round(intentsQ.data.fallbackRate * 100)} %`
              : '—'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 px-4 py-3">
          <Input
            placeholder="Filtrer par id, catégorie, scope…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="max-w-md"
          />
          {msg ? <p className="text-xs text-emerald-600">{msg}</p> : null}
          {err ? <p className="text-xs text-red-600">{err}</p> : null}
          <div className="overflow-x-auto rounded-lg border border-border/60">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Intent</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Hits</TableHead>
                  <TableHead>👎/👍</TableHead>
                  <TableHead>État</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="font-mono text-xs">{row.id}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {row.category} · {row.scope}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{row.type}</Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {row.stats.hits}
                      {row.stats.denied ? (
                        <span className="text-muted-foreground">
                          {' '}
                          / {row.stats.denied} refus
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="tabular-nums text-xs">
                      {row.stats.thumbsDown} / {row.stats.thumbsUp}
                    </TableCell>
                    <TableCell>
                      <Badge variant={row.enabled ? 'default' : 'outline'}>
                        {row.enabled ? 'ON' : 'OFF'}
                      </Badge>
                    </TableCell>
                    <TableCell className="space-x-1 text-end">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => toggleM.mutate(row)}
                      >
                        {row.enabled ? 'Désactiver' : 'Activer'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEdit(row)}
                      >
                        Éditer
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {editing ? (
            <div className="space-y-2 rounded-lg border border-border/60 p-3">
              <p className="text-sm font-medium">Éditer {editing.id}</p>
              <label className="block text-xs text-muted-foreground">
                Patterns FR (une ligne = un pattern)
                <textarea
                  className="mt-1 min-h-[100px] w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  value={patternsFr}
                  onChange={(e) => setPatternsFr(e.target.value)}
                />
              </label>
              <label className="block text-xs text-muted-foreground">
                Réponse / template FR
                <textarea
                  className="mt-1 min-h-[100px] w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                  value={answerFr}
                  onChange={(e) => setAnswerFr(e.target.value)}
                />
              </label>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={() => saveM.mutate()}
                  disabled={saveM.isPending}
                >
                  Enregistrer
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditing(null)}
                >
                  Annuler
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card className="gap-0 py-0">
        <CardHeader className="border-b border-border/60 px-4 py-3">
          <CardTitle className="text-base">Top questions sans match</CardTitle>
          <CardDescription>
            Candidats pour de nouveaux intents (après fallback LLM).
          </CardDescription>
        </CardHeader>
        <CardContent className="px-4 py-3">
          <div className="overflow-x-auto rounded-lg border border-border/60">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Question</TableHead>
                  <TableHead>Hits</TableHead>
                  <TableHead>Dernier</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(unmatchedQ.data ?? []).map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="max-w-md text-sm">
                      {u.sampleText}
                    </TableCell>
                    <TableCell className="tabular-nums">{u.hitCount}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(u.lastSeenAt).toLocaleString('fr-TN')}
                    </TableCell>
                  </TableRow>
                ))}
                {!unmatchedQ.data?.length ? (
                  <TableRow>
                    <TableCell
                      colSpan={3}
                      className="text-center text-sm text-muted-foreground"
                    >
                      Aucune question non matchée pour l’instant
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
