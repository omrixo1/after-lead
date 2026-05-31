import { Layers, type LucideIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

/** Titre hub (sidebar, en-tête de page, handle route). */
export const WORKSPACE_HUB_TITLE = 'Espace de travail'

/** Icône hub (sidebar, en-tête de page, lancement). */
export const WORKSPACE_HUB_ICON: LucideIcon = Layers

/** Segment URL public (sans « idea-dump »). */
export const WORKSPACE_HUB_SLUG = 'drive-et-notes' as const

/** Préfixe URL du hub (notes + drive). */
export const WORKSPACE_HUB_PATH_PREFIX = `/${WORKSPACE_HUB_SLUG}` as const

/** Ancien préfixe — conservé pour redirections et droits module. */
export const WORKSPACE_HUB_LEGACY_PATH_PREFIX = '/idea-dump' as const

/** Entrée menu / route par défaut (onglet fichiers). */
export const WORKSPACE_HUB_NAV_HREF = `${WORKSPACE_HUB_PATH_PREFIX}/drive` as const

export const WORKSPACE_HUB_CALENDAR_HREF = `${WORKSPACE_HUB_PATH_PREFIX}/calendar` as const

export function workspaceHubNotesFolderPath(folderId: string): string {
  return `${WORKSPACE_HUB_PATH_PREFIX}/folder/${folderId}`
}

export function workspaceHubDriveFolderPath(folderId: string): string {
  return `${WORKSPACE_HUB_NAV_HREF}/folder/${folderId}`
}

export const WORKSPACE_HUB_DRIVE_TRASH_HREF = `${WORKSPACE_HUB_NAV_HREF}/trash` as const

export function workspaceHubDriveTrashPath(): string {
  return WORKSPACE_HUB_DRIVE_TRASH_HREF
}

export function isWorkspaceHubDriveTrashPath(pathname: string): boolean {
  const normalized = pathname.replace(WORKSPACE_HUB_LEGACY_PATH_PREFIX, WORKSPACE_HUB_PATH_PREFIX)
  return (
    normalized === WORKSPACE_HUB_DRIVE_TRASH_HREF ||
    normalized.endsWith('/drive/trash')
  )
}

export function isWorkspaceHubPath(pathname: string): boolean {
  return (
    pathname === WORKSPACE_HUB_PATH_PREFIX ||
    pathname.startsWith(`${WORKSPACE_HUB_PATH_PREFIX}/`) ||
    pathname === WORKSPACE_HUB_LEGACY_PATH_PREFIX ||
    pathname.startsWith(`${WORKSPACE_HUB_LEGACY_PATH_PREFIX}/`)
  )
}

/** Clé d’onglet AppLayout (doit correspondre au href du menu latéral). */
export function resolveLayoutTabHref(pathname: string): string {
  const normalized = pathname.replace(WORKSPACE_HUB_LEGACY_PATH_PREFIX, WORKSPACE_HUB_PATH_PREFIX)
  if (isWorkspaceHubPath(normalized)) {
    return WORKSPACE_HUB_NAV_HREF
  }
  if (pathname === '/integrations' || pathname.startsWith('/integrations/')) {
    return pathname
  }
  return `/${pathname.split('/').filter(Boolean)[0] ?? 'dashboard'}`
}

export function normalizeLayoutTabHref(href: string): string {
  if (
    href === WORKSPACE_HUB_PATH_PREFIX ||
    href.startsWith(`${WORKSPACE_HUB_PATH_PREFIX}/`) ||
    href === WORKSPACE_HUB_LEGACY_PATH_PREFIX ||
    href.startsWith(`${WORKSPACE_HUB_LEGACY_PATH_PREFIX}/`)
  ) {
    return WORKSPACE_HUB_NAV_HREF
  }
  return href
}

export function isWorkspaceHubNotesFolderPath(pathname: string, folderId: string): boolean {
  const suffix = `/folder/${folderId}`
  if (!pathname.endsWith(suffix)) return false
  return !pathname.includes(`${WORKSPACE_HUB_PATH_PREFIX}/drive/`) &&
    !pathname.includes(`${WORKSPACE_HUB_LEGACY_PATH_PREFIX}/drive/`)
}

export function hasWorkspaceHubModuleAccess(access: string[] | undefined): boolean {
  const allowed = new Set(access ?? [])
  return (
    allowed.has(WORKSPACE_HUB_PATH_PREFIX) ||
    allowed.has(WORKSPACE_HUB_LEGACY_PATH_PREFIX) ||
    allowed.has('/drive') ||
    allowed.has('/calendar') ||
    allowed.has('/dashboard')
  )
}

/** Mappe /idea-dump/... → /drive-et-notes/... */
export function mapLegacyWorkspaceHubPath(pathname: string): string | null {
  if (!pathname.startsWith(WORKSPACE_HUB_LEGACY_PATH_PREFIX)) return null
  const rest = pathname.slice(WORKSPACE_HUB_LEGACY_PATH_PREFIX.length)
  return `${WORKSPACE_HUB_PATH_PREFIX}${rest}`
}

export type WorkspaceHubTab = 'notes' | 'drive' | 'calendar'

export const WORKSPACE_HUB_TAB_META: Array<{ id: WorkspaceHubTab; label: string }> = [
  { id: 'drive', label: 'Drive' },
  { id: 'notes', label: 'Notes & Docs' },
  { id: 'calendar', label: 'Calendrier' },
]

export function workspaceHubTabFromPath(pathname: string): WorkspaceHubTab {
  const normalized = pathname.replace(WORKSPACE_HUB_LEGACY_PATH_PREFIX, WORKSPACE_HUB_PATH_PREFIX)
  if (normalized.includes(`${WORKSPACE_HUB_PATH_PREFIX}/drive`)) return 'drive'
  if (normalized.includes(`${WORKSPACE_HUB_PATH_PREFIX}/calendar`)) return 'calendar'
  return 'notes'
}

export function workspaceHubHomePath(tab: WorkspaceHubTab): string {
  if (tab === 'drive') return WORKSPACE_HUB_NAV_HREF
  if (tab === 'calendar') return WORKSPACE_HUB_CALENDAR_HREF
  return WORKSPACE_HUB_PATH_PREFIX
}

export const workspaceHubTabClass = (active: boolean) =>
  cn(
    'min-w-0 flex-1 rounded-lg px-2 py-2.5 text-center text-xs font-medium transition-colors sm:px-3 sm:py-2 sm:text-sm',
    active
      ? 'bg-white text-[#1F2937] dark:bg-card dark:text-foreground'
      : 'text-muted-foreground hover:text-foreground',
  )
