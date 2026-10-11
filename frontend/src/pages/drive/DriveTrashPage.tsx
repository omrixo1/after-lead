import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Info, RefreshCw, Trash2 } from 'lucide-react'

import { DriveTrashPageSkeleton } from '@/components/drive/drive-trash-skeleton'
import { DriveTrashSection } from '@/components/drive/drive-trash-section'
import { IdeaDumpTrashSection } from '@/components/idea-dump/idea-dump-trash-section'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/auth/auth-context'
import { DRIVE_TRASH_RETENTION_DAYS } from '@/lib/drive-constants'
import {
  fetchIdeaDumpTrash,
  purgeIdeaDumpFolder,
  purgeIdeaDumpNote,
  restoreIdeaDumpFolder,
  restoreIdeaDumpNote,
} from '@/lib/idea-dump-api'
import type { IdeaDumpTrash } from '@/lib/idea-dump-storage'
import { countWorkspaceHubTrashItems } from '@/lib/workspace-hub-trash-count'
import {
  hasWorkspaceHubTrashCache,
  loadCachedIdeaDumpTrash,
  scheduleCachedIdeaDumpTrash,
} from '@/lib/workspace-hub-trash-cache'
import { WORKSPACE_HUB_NAV_HREF } from '@/lib/workspace-hub-tabs'
import { useReportWorkspaceHubTrashCount } from '@/pages/workspace/workspace-hub-drive-header-bridge'
import { useWorkspaceHubView } from '@/pages/workspace/workspace-hub-view-context'
import { cn } from '@/lib/utils'

import { useDriveContext } from './drive-context'

const EMPTY_IDEA_TRASH: IdeaDumpTrash = {
  retentionDays: 15,
  folders: [],
  notes: [],
  totalSizeBytes: 0,
}

export function DriveTrashPage() {
  const navigate = useNavigate()
  const { token, user } = useAuth()
  const userId = user?.id ?? ''
  const tenantId = user?.tenantId
  const { view: driveView } = useWorkspaceHubView('drive')
  const { view: notesView } = useWorkspaceHubView('notes')
  const {
    trash: driveTrash,
    trashStatus: driveTrashStatus,
    trashError: driveTrashError,
    trashBusyId: driveBusyId,
    hasTrashCache: hasDriveTrashCache,
    refreshTrash: refreshDriveTrash,
    handleRestoreFolder,
    handleRestoreFile,
    handlePurgeFolder,
    handlePurgeFile,
  } = useDriveContext()

  const initialIdeaTrashCache = useMemo(
    () => (userId ? loadCachedIdeaDumpTrash(tenantId, userId) : null),
    [tenantId, userId],
  )

  const [ideaTrash, setIdeaTrash] = useState<IdeaDumpTrash>(
    () => initialIdeaTrashCache ?? EMPTY_IDEA_TRASH,
  )
  const [ideaTrashStatus, setIdeaTrashStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    () => (initialIdeaTrashCache ? 'ready' : 'idle'),
  )
  const [ideaTrashError, setIdeaTrashError] = useState<string | null>(null)
  const [ideaBusyId, setIdeaBusyId] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const hasHubTrashCache = useMemo(
    () =>
      hasDriveTrashCache ||
      (userId ? hasWorkspaceHubTrashCache(tenantId, userId) : false),
    [hasDriveTrashCache, tenantId, userId],
  )

  const applyIdeaTrash = useCallback(
    (next: IdeaDumpTrash, options?: { persistCache?: boolean }) => {
      setIdeaTrash(next)
      if (options?.persistCache !== false && userId) {
        scheduleCachedIdeaDumpTrash(tenantId, userId, next)
      }
    },
    [tenantId, userId],
  )

  const refreshIdeaTrash = useCallback(async (options?: { silent?: boolean }) => {
    if (!token) {
      applyIdeaTrash(EMPTY_IDEA_TRASH, { persistCache: false })
      setIdeaTrashStatus('ready')
      return
    }
    if (!options?.silent) {
      setIdeaTrashStatus('loading')
      setIdeaTrashError(null)
    }
    try {
      const data = await fetchIdeaDumpTrash(token)
      applyIdeaTrash(data)
      setIdeaTrashStatus('ready')
      setIdeaTrashError(null)
    } catch {
      if (options?.silent) return
      setIdeaTrashError('Impossible de charger les notes supprimées.')
      setIdeaTrashStatus('error')
    }
  }, [token, applyIdeaTrash])

  const refreshAll = useCallback(
    async (options?: { silent?: boolean }) => {
      await Promise.all([refreshDriveTrash(options), refreshIdeaTrash(options)])
    },
    [refreshDriveTrash, refreshIdeaTrash],
  )

  useEffect(() => {
    const cached = userId ? loadCachedIdeaDumpTrash(tenantId, userId) : null
    applyIdeaTrash(cached ?? EMPTY_IDEA_TRASH, { persistCache: false })
    setIdeaTrashStatus(cached ? 'ready' : 'idle')
    setIdeaTrashError(null)
  }, [token, tenantId, userId, applyIdeaTrash])

  useEffect(() => {
    if (!token) return
    const silent = hasWorkspaceHubTrashCache(tenantId, userId)
    void refreshAll({ silent })
  }, [token, tenantId, userId, refreshAll])

  const driveLoading = driveTrashStatus === 'idle' || driveTrashStatus === 'loading'
  const ideaLoading = ideaTrashStatus === 'idle' || ideaTrashStatus === 'loading'
  const isLoading = driveLoading || ideaLoading
  const driveReady = driveTrashStatus === 'ready'
  const ideaReady = ideaTrashStatus === 'ready'
  const isReady = driveReady && ideaReady

  const driveTotal =
    driveTrash.folders.length +
    driveTrash.files.filter(
      (f) => !f.folderId || !driveTrash.folders.some((d) => d.id === f.folderId),
    ).length
  const ideaTotal =
    ideaTrash.folders.length +
    ideaTrash.notes.filter(
      (n) => !n.folderId || !ideaTrash.folders.some((f) => f.id === n.folderId),
    ).length
  const total = countWorkspaceHubTrashItems(driveTrash, ideaTrash)

  useReportWorkspaceHubTrashCount(isReady ? total : 0)

  const retention = driveTrash.retentionDays || DRIVE_TRASH_RETENTION_DAYS

  const subtitle = useMemo(() => {
    if (isLoading) return 'Chargement en cours…'
    if (driveTrashStatus === 'error' && ideaTrashStatus === 'error') {
      return 'Impossible d’afficher la corbeille'
    }
    const countLabel = `${total} élément${total !== 1 ? 's' : ''}`
    return `${countLabel} · conservés ${retention} jours`
  }, [isLoading, driveTrashStatus, ideaTrashStatus, total, retention])

  async function runIdeaTrashAction(id: string, action: () => Promise<unknown>) {
    if (!token) return
    setIdeaBusyId(id)
    try {
      await action()
      await refreshIdeaTrash({ silent: true })
    } finally {
      setIdeaBusyId(null)
    }
  }

  async function handleRefreshClick() {
    setRefreshing(true)
    try {
      await refreshAll({ silent: false })
    } finally {
      setRefreshing(false)
    }
  }

  const showGlobalEmpty = isReady && total === 0
  const partialError =
    (driveTrashStatus === 'error' && ideaReady) || (ideaTrashStatus === 'error' && driveReady)

  return (
    <section
      aria-labelledby="drive-trash-page-heading"
      className={cn(
        'idea-dump-section-enter min-w-0 transition-opacity duration-200',
        hasHubTrashCache && (isLoading || refreshing) && 'opacity-[0.98]',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="mt-0.5 shrink-0"
            aria-label="Retour au Drive"
            onClick={() => navigate(WORKSPACE_HUB_NAV_HREF)}
          >
            <ArrowLeft className="size-4" aria-hidden />
          </Button>
          <div className="min-w-0 flex-1">
            <h1
              id="drive-trash-page-heading"
              className="text-lg font-bold text-[#121212] dark:text-foreground"
            >
              Corbeille
            </h1>
            <p className="mt-1 text-sm text-[#868C98] dark:text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 shrink-0 gap-1.5"
          disabled={isLoading || refreshing}
          onClick={() => void handleRefreshClick()}
        >
          <RefreshCw
            className={cn('size-4', (isLoading || refreshing) && 'animate-spin')}
            aria-hidden
          />
          Actualiser
        </Button>
      </div>

      {!isLoading ? (
        <div
          className={cn(
            'mt-6 flex gap-3 rounded-xl border border-[#E8EAED]/90 bg-white px-4 py-3',
            'dark:border-border dark:bg-card',
          )}
          role="note"
        >
          <Info className="mt-0.5 size-4 shrink-0 text-[#6B7280] dark:text-muted-foreground" aria-hidden />
          <p className="text-sm text-[#525866] dark:text-muted-foreground">
            Les éléments du Drive et des Notes restent accessibles pendant{' '}
            <span className="font-medium text-[#121212] dark:text-foreground">{retention} jours</span>
            , puis sont supprimés automatiquement. Vous pouvez les restaurer ou les effacer
            définitivement avant cette date.
          </p>
        </div>
      ) : null}

      {driveTrashStatus === 'error' && ideaTrashStatus === 'error' ? (
        <div
          className="mt-8 flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">Erreur de chargement</p>
            <p className="mt-1 text-destructive/90">
              {driveTrashError ?? ideaTrashError ?? 'Impossible de charger la corbeille.'}
            </p>
          </div>
        </div>
      ) : null}

      {partialError ? (
        <div
          className="mt-6 flex items-start gap-3 rounded-xl border border-amber-200/80 bg-amber-50/80 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
          role="alert"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            {driveTrashStatus === 'error'
              ? (driveTrashError ?? 'Impossible de charger la corbeille Drive.')
              : (ideaTrashError ?? 'Impossible de charger la corbeille Notes.')}
          </p>
        </div>
      ) : null}

      {isLoading ? <DriveTrashPageSkeleton view={driveView} /> : null}

      {showGlobalEmpty ? (
        <div
          className={cn(
            'mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed',
            'border-[#D8DCE3] bg-white/60 px-6 py-14 text-center dark:border-border dark:bg-card/40',
          )}
        >
          <div className="flex size-14 items-center justify-center rounded-full bg-[#F5F6F8] dark:bg-muted">
            <Trash2 className="size-7 text-[#9CA3AF] dark:text-muted-foreground" strokeWidth={1.5} aria-hidden />
          </div>
          <p className="mt-4 text-sm font-medium text-[#525866] dark:text-foreground">
            La corbeille est vide
          </p>
          <p className="mt-1.5 max-w-md text-xs text-[#868C98] dark:text-muted-foreground">
            Les fichiers, dossiers Drive et notes supprimés s’afficheront ici pendant {retention}{' '}
            jours.
          </p>
        </div>
      ) : null}

      {!isLoading && !showGlobalEmpty && driveTrashStatus !== 'error' ? (
        <div className="mt-10 space-y-2">
          <h2 className="text-sm font-semibold tracking-tight text-[#121212] dark:text-foreground">
            Drive
            {driveTotal > 0 ? (
              <span className="ml-2 font-normal text-[#868C98] dark:text-muted-foreground">
                ({driveTotal})
              </span>
            ) : null}
          </h2>
          {driveTotal > 0 ? (
            <DriveTrashSection
              trash={driveTrash}
              loading={false}
              busyId={driveBusyId}
              view={driveView}
              variant="page"
              showHeader={false}
              onRestoreFolder={(id) => void handleRestoreFolder(id)}
              onRestoreFile={(id) => void handleRestoreFile(id)}
              onPurgeFolder={(id) => void handlePurgeFolder(id)}
              onPurgeFile={(id) => void handlePurgeFile(id)}
            />
          ) : (
            <p className="text-sm text-[#868C98] dark:text-muted-foreground">
              Aucun élément Drive dans la corbeille.
            </p>
          )}
        </div>
      ) : null}

      {!isLoading && !showGlobalEmpty && ideaTrashStatus !== 'error' && token ? (
        <>
          {ideaTotal > 0 ? (
            <IdeaDumpTrashSection
              className="mt-10"
              trash={ideaTrash}
              loading={false}
              busyId={ideaBusyId}
              view={notesView}
              onRestoreFolder={(id) =>
                void runIdeaTrashAction(id, () => restoreIdeaDumpFolder(token, id))
              }
              onRestoreNote={(id) =>
                void runIdeaTrashAction(id, () => restoreIdeaDumpNote(token, id))
              }
              onPurgeFolder={(id) =>
                void runIdeaTrashAction(id, () => purgeIdeaDumpFolder(token, id))
              }
              onPurgeNote={(id) => void runIdeaTrashAction(id, () => purgeIdeaDumpNote(token, id))}
            />
          ) : (
            <div className="mt-10">
              <h2 className="text-sm font-semibold tracking-tight text-[#121212] dark:text-foreground">
                Notes & Docs
              </h2>
              <p className="mt-2 text-sm text-[#868C98] dark:text-muted-foreground">
                Aucune note ou dossier supprimé.
              </p>
            </div>
          )}
        </>
      ) : null}
    </section>
  )
}
