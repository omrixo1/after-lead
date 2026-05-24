import { ExternalLink, Loader2, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/Skeleton'
import { ApiError } from '@/lib/api'
import {
  createDeveloperApiCredential,
  deleteDeveloperApiCredential,
  getDeveloperApiCredentials,
  type DeveloperApiCredential,
} from '@/lib/app-settings-api'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

import { API_DOCS_URL, DEVELOPER_KEYS_LIMIT } from './settings-types'

export function SettingsDeveloperTab() {
  const { user, token } = useAuth()
  const [developerCredentials, setDeveloperCredentials] = useState<DeveloperApiCredential[]>([])
  const [pendingDeveloperDeleteId, setPendingDeveloperDeleteId] = useState<string | null>(null)
  const [copiedDeveloperField, setCopiedDeveloperField] = useState<string | null>(null)
  const [visibleDeveloperSecrets, setVisibleDeveloperSecrets] = useState<Set<string>>(new Set())
  const [developerLoading, setDeveloperLoading] = useState(false)
  const [developerError, setDeveloperError] = useState<string | null>(null)
  const [developerGenerating, setDeveloperGenerating] = useState(false)
  const [developerDeletingId, setDeveloperDeletingId] = useState<string | null>(null)

  const loadDeveloperCredentials = useCallback(async () => {
    if (!token || !user?.isSuperAdmin) return
    setDeveloperLoading(true)
    setDeveloperError(null)
    try {
      const rows = await getDeveloperApiCredentials(token)
      setDeveloperCredentials(rows)
    } catch (e) {
      setDeveloperError(e instanceof ApiError ? e.message : 'Chargement des cles impossible.')
    } finally {
      setDeveloperLoading(false)
    }
  }, [token, user?.isSuperAdmin])

  useEffect(() => {
    void loadDeveloperCredentials()
  }, [loadDeveloperCredentials])

  async function generateDeveloperCredentials() {
    if (!token || !user?.isSuperAdmin || developerCredentials.length >= DEVELOPER_KEYS_LIMIT) return
    setDeveloperError(null)
    setDeveloperGenerating(true)
    try {
      const next = await createDeveloperApiCredential(token)
      setDeveloperCredentials(next)
    } catch (e) {
      setDeveloperError(e instanceof ApiError ? e.message : 'Generation de cle impossible.')
    } finally {
      setDeveloperGenerating(false)
    }
  }

  async function removeDeveloperCredential(id: string) {
    if (!token || !user?.isSuperAdmin) return
    setDeveloperError(null)
    setDeveloperDeletingId(id)
    try {
      const next = await deleteDeveloperApiCredential(token, id)
      setDeveloperCredentials(next)
    } catch (e) {
      setDeveloperError(e instanceof ApiError ? e.message : 'Suppression de cle impossible.')
    } finally {
      setDeveloperDeletingId(null)
    }
  }

  async function copyDeveloperValue(fieldId: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedDeveloperField(fieldId)
      window.setTimeout(() => {
        setCopiedDeveloperField((current) => (current === fieldId ? null : current))
      }, 1400)
    } catch {
      // silently ignore clipboard failures
    }
  }

  function toggleDeveloperSecretVisibility(credentialId: string) {
    setVisibleDeveloperSecrets((prev) => {
      const next = new Set(prev)
      if (next.has(credentialId)) next.delete(credentialId)
      else next.add(credentialId)
      return next
    })
  }

  return (
    <>
{pendingDeveloperDeleteId ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={() => setPendingDeveloperDeleteId(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h3 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                Supprimer cette cle ?
              </h3>
              <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                Cette action supprimera definitivement la paire API Key / Secret Key.
              </p>
            </div>
            <div className="flex justify-end gap-2 px-5 py-4">
              <Button
                type="button"
                variant="outline"
                className="rounded-lg"
                onClick={() => setPendingDeveloperDeleteId(null)}
              >
                Annuler
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="rounded-lg"
                onClick={() => {
                  void removeDeveloperCredential(pendingDeveloperDeleteId)
                  setPendingDeveloperDeleteId(null)
                }}
                disabled={developerDeletingId === pendingDeveloperDeleteId}
              >
                {developerDeletingId === pendingDeveloperDeleteId ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Suppression…
                  </>
                ) : (
                  'Supprimer'
                )}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
<article className={cn(academyCard)}>
            <header className={cn('flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
              <p className="min-w-0 flex-1 text-sm leading-snug text-[#6B7280] dark:text-muted-foreground">
                Gestion des cles API et acces a la documentation.
              </p>
              <a
                href={API_DOCS_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#1F2937] transition-colors hover:bg-[#F9FAFB] dark:border-border dark:bg-card dark:text-foreground dark:hover:bg-muted/40"
              >
                Documentation API
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </header>
            <div className="space-y-5 px-5 py-5">
              <section
                className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(31,41,55,0.04)] sm:p-5 dark:border-border dark:bg-card dark:shadow-none"
                aria-label="Acces API developpeur"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#1F2937] dark:text-foreground">
                      Identifiants developpeur
                    </p>
                    <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                      Gerez jusqu&apos;a {DEVELOPER_KEYS_LIMIT} paires de cles.
                    </p>
                  </div>
                  <Button
                    type="button"
                    className={cn(academyPrimarySolidButtonClass)}
                    onClick={generateDeveloperCredentials}
                    disabled={
                      developerCredentials.length >= DEVELOPER_KEYS_LIMIT ||
                      developerLoading ||
                      developerGenerating
                    }
                  >
                    {developerGenerating ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                        Generation…
                      </>
                    ) : (
                      'Generer une cle'
                    )}
                  </Button>
                </div>
                {developerError ? (
                  <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#7F1D1D]/20 dark:text-[#FCA5A5]">
                    {developerError}
                  </p>
                ) : null}
                <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                  {developerCredentials.length}/{DEVELOPER_KEYS_LIMIT} cles generees.
                </p>
                <div className="space-y-3">
                  {developerLoading ? (
                    <div className="space-y-3">
                      {[0, 1].map((idx) => (
                        <div
                          key={`dev-skeleton-${idx}`}
                          className="space-y-3 rounded-lg border border-[#E5E7EB] bg-[#FCFCFD] p-3 dark:border-border dark:bg-muted/20"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Skeleton className="h-4 w-40 rounded" />
                            <Skeleton className="h-7 w-7 rounded-lg" />
                          </div>
                          <div className="space-y-1.5">
                            <Skeleton className="h-3 w-16 rounded" />
                            <div className="relative">
                              <Skeleton className="h-10 w-full rounded-lg" />
                              <Skeleton className="absolute right-1 top-1/2 h-8 w-12 -translate-y-1/2 rounded-md" />
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <Skeleton className="h-3 w-20 rounded" />
                            <div className="relative">
                              <Skeleton className="h-10 w-full rounded-lg" />
                              <Skeleton className="absolute right-14 top-1/2 h-8 w-12 -translate-y-1/2 rounded-md" />
                              <Skeleton className="absolute right-1 top-1/2 h-8 w-12 -translate-y-1/2 rounded-md" />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : developerCredentials.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/80 px-3 py-3 text-xs text-[#6B7280] dark:border-border dark:bg-muted/20 dark:text-muted-foreground">
                      Aucune cle generee pour le moment.
                    </p>
                  ) : (
                    developerCredentials.map((cred) => (
                        <div
                          key={cred.id}
                          className="space-y-3 rounded-lg border border-[#E5E7EB] bg-[#FCFCFD] p-3 dark:border-border dark:bg-muted/20"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#1F2937] dark:text-foreground">
                              Cle creee le{' '}
                              {new Date(cred.createdAt).toLocaleString('fr-FR', {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                            <Button
                              type="button"
                              variant="destructive"
                              size="icon-sm"
                              className="rounded-lg"
                              aria-label="Supprimer cette cle"
                              disabled={developerDeletingId === cred.id}
                              onClick={() => setPendingDeveloperDeleteId(cred.id)}
                            >
                              {developerDeletingId === cred.id ? (
                                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                              ) : (
                                <Trash2 className="size-3.5" aria-hidden />
                              )}
                            </Button>
                          </div>
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-medium text-[#6B7280] dark:text-muted-foreground">API Key</p>
                            <div className="relative">
                              <Input readOnly value={cred.apiKey} className="h-10 rounded-lg pr-20 font-mono text-sm" />
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="absolute right-1 top-1/2 h-8 -translate-y-1/2 rounded-md px-2 text-xs transition-all duration-200 ease-out hover:scale-[1.02] active:scale-[0.98]"
                                onClick={() => void copyDeveloperValue(`${cred.id}:api`, cred.apiKey)}
                              >
                                {copiedDeveloperField === `${cred.id}:api` ? 'Copied' : 'Copy'}
                              </Button>
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-medium text-[#6B7280] dark:text-muted-foreground">Secret Key</p>
                            <div className="relative">
                              <Input
                                readOnly
                                type={visibleDeveloperSecrets.has(cred.id) ? 'text' : 'password'}
                                value={cred.secretKey}
                                className="h-10 rounded-lg pr-36 font-mono text-sm"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="absolute right-14 top-1/2 h-8 -translate-y-1/2 rounded-md px-2 text-xs transition-all duration-200 ease-out hover:scale-[1.02] active:scale-[0.98]"
                                onClick={() => toggleDeveloperSecretVisibility(cred.id)}
                              >
                                {visibleDeveloperSecrets.has(cred.id) ? 'Hide' : 'Show'}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="absolute right-1 top-1/2 h-8 -translate-y-1/2 rounded-md px-2 text-xs transition-all duration-200 ease-out hover:scale-[1.02] active:scale-[0.98]"
                                onClick={() => void copyDeveloperValue(`${cred.id}:secret`, cred.secretKey)}
                              >
                                {copiedDeveloperField === `${cred.id}:secret` ? 'Copied' : 'Copy'}
                              </Button>
                            </div>
                          </div>
                        </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </article>
    </>
  )
}
