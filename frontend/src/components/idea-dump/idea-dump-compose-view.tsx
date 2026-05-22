import { Dialog as DialogPrimitive } from 'radix-ui'
import { ArrowLeft, Bell, Trash2 } from 'lucide-react'
import type { Editor } from '@tiptap/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'

import { IdeaDumpColorPicker } from '@/components/idea-dump/idea-dump-color-picker'
import { IdeaDumpDocumentMenu } from '@/components/idea-dump/idea-dump-document-menu'
import { IdeaDumpFolderSelect } from '@/components/idea-dump/idea-dump-folder-select'
import { IdeaDumpRichEditor } from '@/components/idea-dump/idea-dump-rich-editor'
import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { formatReminderLabel } from '@/lib/idea-dump-constants'
import { safeGetEditorHtml } from '@/lib/idea-dump-editor-view'
import { prefetchIdeaDumpMediaFromHtml } from '@/lib/idea-dump-authenticated-media'
import { IDEA_DUMP_COMPOSE_ROOT_CLASS } from '@/components/idea-dump/idea-dump-compose-layout'
import type { IdeaDumpExportOptions } from '@/lib/idea-dump-document-export'
import { useIdeaDumpPalette } from '@/lib/idea-dump-theme'
import { useAuth } from '@/auth/auth-context'
import {
  deriveAutoTitleFromContent,
  isEmptyEditorHtml,
  isHtmlContent,
  joinNoteBody,
  splitNoteBody,
} from '@/lib/idea-dump-html'
import {
  clearComposeDraft,
  composeNoteKey,
  flushComposeDraft,
  loadComposeDraft,
  scheduleComposeDraft,
} from '@/lib/idea-dump-compose-draft-cache'
import type { IdeaFolder, IdeaNote, IdeaNoteColor, IdeaNoteDraft } from '@/lib/idea-dump-storage'
import { cn } from '@/lib/utils'

type ComposeFields = {
  title: string
  content: string
  color: IdeaNoteColor
  folderId: string | null
  reminderLocal: string
  savedNoteId: string | null
}

function resolveComposeFields(
  editing: IdeaNote | null,
  defaultFolderId: string | null | undefined,
  tenantId: string | undefined,
  userId: string,
): ComposeFields {
  const noteKey = composeNoteKey(editing?.id, defaultFolderId)
  const draft = userId ? loadComposeDraft(tenantId, userId, noteKey) : null
  const parts = splitNoteBody(editing?.body ?? '')
  const serverAt = editing?.updatedAt ?? ''
  const draftWins =
    draft &&
    (!serverAt || new Date(draft.updatedAt).getTime() > new Date(serverAt).getTime())

  if (draftWins) {
    return {
      title: draft.title,
      content: draft.content,
      color: draft.color,
      folderId: draft.folderId,
      reminderLocal: draft.reminderLocal,
      savedNoteId: draft.savedNoteId ?? editing?.id ?? null,
    }
  }

  return {
    title: parts.title,
    content: parts.content,
    color: editing?.color ?? 'none',
    folderId: editing?.folderId ?? defaultFolderId ?? null,
    reminderLocal: toDatetimeLocalValue(editing?.reminderAt ?? null),
    savedNoteId: editing?.id ?? null,
  }
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fromDatetimeLocalValue(value: string): string | null {
  if (!value.trim()) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

type IdeaDumpComposeViewProps = {
  editing: IdeaNote | null
  folders: IdeaFolder[]
  defaultFolderId?: string | null
  onBack: () => void
  onAutoSave: (
    draft: IdeaNoteDraft,
    noteId: string | null,
  ) => string | undefined | Promise<string | undefined>
  uploadImage?: (file: File, noteId: string | null) => Promise<string>
  onDelete?: (noteId: string) => void
}

export function IdeaDumpComposeView({
  editing,
  folders,
  defaultFolderId,
  onBack,
  onAutoSave,
  onDelete,
  uploadImage,
}: IdeaDumpComposeViewProps) {
  const { token, user } = useAuth()
  const userId = user?.id ?? ''
  const tenantId = user?.tenantId
  const { setContentChrome } = useOutletContext<AppLayoutOutletContext>()
  const initialFields = useMemo(
    () => resolveComposeFields(editing, defaultFolderId, tenantId, userId),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- réinit uniquement au changement de note
    [editing?.id, defaultFolderId, tenantId, userId],
  )
  const [title, setTitle] = useState(initialFields.title)
  const [content, setContent] = useState(initialFields.content)
  const [color, setColor] = useState<IdeaNoteColor>(initialFields.color)
  const [folderId, setFolderId] = useState<string | null>(initialFields.folderId)
  const [reminderLocal, setReminderLocal] = useState(initialFields.reminderLocal)
  const [savedNoteId, setSavedNoteId] = useState<string | null>(initialFields.savedNoteId)
  const [reminderOpen, setReminderOpen] = useState(false)
  const [reminderDraft, setReminderDraft] = useState('')

  const lastSavedSnapshot = useRef('')
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savedNoteIdRef = useRef<string | null>(editing?.id ?? null)
  const saveInFlightRef = useRef<Promise<void> | null>(null)
  const isLeavingRef = useRef(false)
  const isFirstMount = useRef(true)
  const userEditedTitle = useRef(false)
  const editorRef = useRef<Editor | null>(null)
  useEffect(() => {
    setContentChrome('full')
    return () => setContentChrome('default')
  }, [setContentChrome])

  const editingId = editing?.id ?? 'new'
  const noteKey = composeNoteKey(savedNoteId ?? editing?.id, defaultFolderId)
  const composeDraftKeyRef = useRef(noteKey)
  composeDraftKeyRef.current = noteKey

  const handleUploadImage = useCallback(
    (file: File) => {
      if (!uploadImage) {
        return Promise.reject(new Error('Téléversement indisponible'))
      }
      return uploadImage(file, savedNoteId ?? editing?.id ?? null)
    },
    [uploadImage, savedNoteId, editing?.id],
  )

  useEffect(() => {
    const fields = resolveComposeFields(editing, defaultFolderId, tenantId, userId)
    setTitle(fields.title)
    setContent(fields.content)
    setColor(fields.color)
    setFolderId(fields.folderId)
    setReminderLocal(fields.reminderLocal)
    setSavedNoteId(fields.savedNoteId)
    savedNoteIdRef.current = fields.savedNoteId
    isFirstMount.current = true
    userEditedTitle.current = Boolean(fields.title.trim())
  }, [editingId, editing, defaultFolderId, tenantId, userId])

  useEffect(() => {
    if (isFirstMount.current || !userId) return
    scheduleComposeDraft(tenantId, userId, composeDraftKeyRef.current, {
      title,
      content,
      color,
      folderId,
      reminderLocal,
      savedNoteId: savedNoteIdRef.current,
    })
  }, [title, content, color, folderId, reminderLocal, tenantId, userId])

  useEffect(() => () => flushComposeDraft(), [])

  useEffect(() => {
    if (userEditedTitle.current || title.trim()) return
    const derived = deriveAutoTitleFromContent(content)
    if (derived) setTitle(derived)
  }, [content, title])

  useEffect(() => {
    prefetchIdeaDumpMediaFromHtml(content, token)
  }, [content, token, editingId])

  const palette = useIdeaDumpPalette(color)
  const headerFallback = editing ? 'Sans titre' : 'Nouvelle note'

  const exportOptions = useMemo((): IdeaDumpExportOptions => {
    return {
      authToken: token,
      getContent: () => safeGetEditorHtml(editorRef.current) ?? content,
      bodyOnly: true,
    }
  }, [token, content])

  const buildDraft = useCallback((): IdeaNoteDraft | null => {
    let t = title.trim()
    let c = content
    if (!t && c.trim() && !userEditedTitle.current) {
      t = deriveAutoTitleFromContent(c)
      if (!isHtmlContent(c)) {
        const newline = c.indexOf('\n')
        if (newline !== -1) {
          c = c.slice(newline + 1).replace(/^\n+/, '')
        }
      }
    }
    const body = joinNoteBody(t, c).trim()
    if (!body) return null
    return {
      body,
      color,
      folderId,
      reminderAt: fromDatetimeLocalValue(reminderLocal),
    }
  }, [title, content, color, folderId, reminderLocal])

  const snapshotDraft = useCallback(
    (draft: IdeaNoteDraft | null) =>
      draft ? JSON.stringify(draft) : '',
    [],
  )

  const persistDraft = useCallback(async () => {
    const draft = buildDraft()
    const snapshot = snapshotDraft(draft)
    if (snapshot === lastSavedSnapshot.current) return
    if (!draft) {
      lastSavedSnapshot.current = ''
      return
    }

    if (saveInFlightRef.current) {
      await saveInFlightRef.current
      if (snapshot === lastSavedSnapshot.current) return
    }

    const run = async () => {
      const previousKey = composeDraftKeyRef.current
      const newId = await Promise.resolve(onAutoSave(draft, savedNoteIdRef.current))
      if (newId) {
        savedNoteIdRef.current = newId
        setSavedNoteId(newId)
        if (previousKey !== newId) {
          clearComposeDraft(tenantId, userId, previousKey)
        }
      }
      lastSavedSnapshot.current = snapshot
    }

    const promise = run()
    saveInFlightRef.current = promise
    try {
      await promise
    } finally {
      if (saveInFlightRef.current === promise) {
        saveInFlightRef.current = null
      }
    }
  }, [buildDraft, onAutoSave, snapshotDraft, tenantId, userId, defaultFolderId])

  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false
      lastSavedSnapshot.current = snapshotDraft(buildDraft())
      return
    }

    const snapshot = snapshotDraft(buildDraft())
    if (snapshot === lastSavedSnapshot.current) return

    if (saveTimer.current) clearTimeout(saveTimer.current)
    const debounceMs =
      content.length > 120_000 ? 2_000 : content.length > 40_000 ? 1_200 : 700
    saveTimer.current = setTimeout(() => {
      void persistDraft()
    }, debounceMs)

    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [title, content, color, folderId, reminderLocal, buildDraft, persistDraft, snapshotDraft])

  async function requestBack() {
    if (isLeavingRef.current) return
    isLeavingRef.current = true
    if (saveTimer.current) clearTimeout(saveTimer.current)
    try {
      await persistDraft()
      flushComposeDraft()
      clearComposeDraft(tenantId, userId, composeDraftKeyRef.current)
    } finally {
      onBack()
    }
  }

  function handleDelete() {
    const id = savedNoteId ?? editing?.id
    if (!id || !onDelete) return
    onDelete(id)
  }

  const notePersisted = Boolean(savedNoteId ?? editing?.id)
  const activeReminderIso = fromDatetimeLocalValue(reminderLocal)
  const activeReminderLabel = activeReminderIso ? formatReminderLabel(activeReminderIso) : null

  function openReminderModal() {
    setReminderDraft(reminderLocal)
    setReminderOpen(true)
  }

  function applyReminder() {
    setReminderLocal(reminderDraft)
    setReminderOpen(false)
  }

  function clearReminder() {
    setReminderDraft('')
    setReminderLocal('')
    setReminderOpen(false)
  }

  function handleImportDocument(payload: { title: string; html: string }) {
    if (payload.title.trim()) {
      setTitle(payload.title.trim())
      userEditedTitle.current = true
    }
    setContent((prev) => {
      const imported = payload.html.trim()
      if (!prev.trim() || isEmptyEditorHtml(prev)) return imported
      return `${prev.trimEnd()}<hr class="idea-dump-import-separator" />${imported}`
    })
  }

  return (
    <>
      <div className={IDEA_DUMP_COMPOSE_ROOT_CLASS}>
        <header
          data-idea-dump-compose-topbar
          className="flex shrink-0 items-center gap-3 border-b border-[#E8EAED] bg-white px-4 py-3 dark:border-border dark:bg-card sm:px-6"
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => void requestBack()}
            aria-label="Retour"
          >
            <ArrowLeft className="size-5" />
          </Button>
          <input
            type="text"
            value={title}
            onFocus={() => {
              userEditedTitle.current = true
            }}
            onChange={(e) => {
              userEditedTitle.current = true
              setTitle(e.target.value)
            }}
            maxLength={120}
            placeholder={headerFallback}
            autoFocus
            className={cn(
              'min-w-0 flex-1 border-0 bg-transparent text-2xl font-semibold tracking-tight outline-none',
              'placeholder:text-[#C4C9D2] dark:placeholder:text-muted-foreground',
              'text-[#121212] dark:text-foreground',
            )}
            aria-label="Titre"
          />
          <div className="flex shrink-0 items-center gap-3 sm:gap-4">
            {folders.length > 0 ? (
              <div className="min-w-[140px] max-w-[200px] shrink-0">
                <IdeaDumpFolderSelect
                  id="idea-folder"
                  folders={folders}
                  value={folderId}
                  onChange={setFolderId}
                />
              </div>
            ) : null}
            <div className="flex h-9 shrink-0 items-center" role="group" aria-label="Couleur de la note">
              <IdeaDumpColorPicker value={color} onChange={setColor} />
            </div>
            <div className="flex shrink-0 items-center gap-2 border-[#E8EAED] sm:border-l sm:pl-4 dark:border-border">
              <IdeaDumpDocumentMenu
                title={title}
                content={content}
                exportOptions={exportOptions}
                onImport={handleImportDocument}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={openReminderModal}
                aria-label={
                  activeReminderLabel
                    ? `Rappel : ${activeReminderLabel}`
                    : 'Définir un rappel'
                }
                title={activeReminderLabel ?? 'Rappel'}
                className={cn(
                  activeReminderLabel &&
                    'bg-[#F5F6F8] text-[#1F2937] dark:bg-muted dark:text-foreground',
                )}
              >
                <Bell className={cn('size-4', activeReminderLabel && 'fill-current opacity-90')} />
              </Button>
              {notePersisted && onDelete ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-destructive hover:text-destructive"
                  onClick={handleDelete}
                  aria-label="Supprimer la note"
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : null}
            </div>
          </div>
        </header>

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-0.5 shrink-0 opacity-70"
            style={{ backgroundColor: palette.editorAccent }}
            aria-hidden
          />
          <IdeaDumpRichEditor
            className="min-h-0 flex-1"
            editorKey={editingId}
            value={content}
            onChange={setContent}
            onEditorReady={(ed) => {
              editorRef.current = ed
            }}
            placeholder="Commencez à écrire…"
            textColor={palette.editorText}
            placeholderColor={palette.muted}
            editorBg={palette.editorBg}
            pinToolbar
            uploadImage={uploadImage ? handleUploadImage : undefined}
          />
        </div>
      </div>


      <DialogPrimitive.Root open={reminderOpen} onOpenChange={setReminderOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
          <DialogPrimitive.Content
            className={cn(
              'fixed left-1/2 top-1/2 z-50 w-[min(400px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2',
              'rounded-2xl border border-[#E8EAED]/80 bg-white p-0 shadow-2xl outline-none dark:border-border dark:bg-card',
            )}
          >
            <div className="px-5 py-4">
              <DialogPrimitive.Title className="flex items-center gap-2 text-base font-semibold text-[#121212] dark:text-foreground">
                <Bell className="size-4" />
                Rappel
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-2 text-sm text-[#6B7280] dark:text-muted-foreground">
                Choisissez la date et l&apos;heure du rappel pour cette note.
              </DialogPrimitive.Description>
              <label htmlFor="idea-reminder-modal" className="mt-4 block text-xs font-medium text-[#6B7280]">
                Date et heure
              </label>
              <input
                id="idea-reminder-modal"
                type="datetime-local"
                value={reminderDraft}
                onChange={(e) => setReminderDraft(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-[#E8EAED] bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-[#1F2937]/10 dark:border-border dark:bg-card"
              />
              {reminderDraft ? (
                <p className="mt-2 text-xs text-[#9CA3AF]">
                  {formatReminderLabel(fromDatetimeLocalValue(reminderDraft)!)}
                </p>
              ) : null}
            </div>
            <div className="flex justify-between gap-2 border-t border-[#F0F1F3] px-5 py-4 dark:border-border">
              <Button
                type="button"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={clearReminder}
                disabled={!reminderLocal && !reminderDraft}
              >
                Retirer le rappel
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => setReminderOpen(false)}>
                  Annuler
                </Button>
                <Button type="button" variant="default" onClick={applyReminder}>
                  Enregistrer
                </Button>
              </div>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  )
}
