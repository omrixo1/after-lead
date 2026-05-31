import { PageLogoLoader } from '@/components/shared/after-lead-loading'
import { academyCard } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

/** Layout compact partagé — pages Paramètres / Intégrations. */

/** Carte — formulaires profil / mot de passe / notifications. */
export const settingsPanelNarrowClass = cn(academyCard, 'mx-auto w-full max-w-xl')

/** Carte standard (sessions, API, boutique). */
export const settingsPanelClass = cn(academyCard, 'mx-auto w-full max-w-2xl')

/** Carte élargie (société, apparence, grille apps). */
export const settingsPanelWideClass = cn(academyCard, 'mx-auto w-full max-w-3xl')

export const settingsCardHeaderClass =
  'border-b border-[#E5E7EB] px-4 py-2.5 dark:border-border'

export const settingsCardHeaderTextClass =
  'min-w-0 text-xs leading-snug text-[#6B7280] dark:text-muted-foreground'

export const settingsCardBodyClass = 'px-4 py-4'

/** Contenu formulaire / liste (largeur portée par la carte parente). */
export const settingsFormShellClass = 'space-y-3'

export const settingsFormShellWideClass = 'space-y-3'

export const settingsFieldClass = 'space-y-1.5'

export const settingsFieldLabelClass = 'text-xs font-medium text-[#1F2937] dark:text-foreground'

export const settingsInputClass =
  'h-9 rounded-lg border-[#E5E7EB] bg-white text-sm dark:border-border dark:bg-background'

export const settingsToggleRowClass =
  'flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0'

export function SettingsTabSkeleton() {
  return (
    <div className={settingsPanelClass}>
      <PageLogoLoader variant="inline" className="min-h-[min(40vh,320px)]" />
    </div>
  )
}

/** Chargement d'une section settings (sessions, prefs, listes…). */
export function SettingsSectionLoader({ className }: { className?: string }) {
  return (
    <PageLogoLoader
      variant="inline"
      className={cn('min-h-[min(28vh,220px)]', className)}
    />
  )
}

/** Libellé français pour `ChannelIntegration.lastSyncAt` (Boutique). */
export function formatShopifyLastSyncLabelFr(lastSyncAt: string | null | undefined): string {
  if (!lastSyncAt) return 'Jamais synchronisé'
  const t = new Date(lastSyncAt).getTime()
  if (Number.isNaN(t)) return 'Jamais synchronisé'
  const sec = Math.max(0, Math.floor((Date.now() - t) / 1000))
  if (sec < 60) {
    return `Dernière sync: il y a ${sec} seconde${sec === 1 ? '' : 's'}`
  }
  const min = Math.floor(sec / 60)
  if (min < 60) {
    return `Dernière sync: il y a ${min} minute${min === 1 ? '' : 's'}`
  }
  const h = Math.floor(min / 60)
  if (h < 24) {
    return `Dernière sync: il y a ${h} heure${h === 1 ? '' : 's'}`
  }
  const d = Math.floor(h / 24)
  return `Dernière sync: il y a ${d} jour${d === 1 ? '' : 's'}`
}

export function ToggleSwitch({
  checked,
  onCheckedChange,
  disabled,
  labelledBy,
}: {
  checked: boolean
  onCheckedChange: (next: boolean) => void
  disabled?: boolean
  labelledBy?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center rounded-full border transition-all duration-200 focus-visible:ring-2 focus-visible:ring-[var(--brand-orange)]/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        checked
          ? 'border-[var(--brand-orange)] bg-[var(--brand-orange)]'
          : 'border-[#D1D5DB] bg-[#D1D5DB] dark:border-[#4B5563] dark:bg-[#4B5563]',
      )}
    >
      <span
        className={cn(
          'pointer-events-none absolute top-1/2 size-6 -translate-y-1/2 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.25)] transition-transform duration-200',
          checked ? 'translate-x-7' : 'translate-x-0.5',
        )}
      />
    </button>
  )
}

export function formatSessionWhenCompact(iso: string) {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

/** UA complet conservé pour title/tooltip ; affichage compact pour la liste. */
export function summarizeUserAgent(ua: string | null): string {
  if (!ua?.trim()) return 'Appareil inconnu'
  const u = ua

  let browser = 'Navigateur'
  if (/Edg\//.test(u)) browser = 'Edge'
  else if (/OPR\/|Opera\//.test(u)) browser = 'Opera'
  else if (/Firefox\//.test(u)) browser = 'Firefox'
  else if (/Chrome\/|Chromium\//.test(u)) browser = 'Chrome'
  else if (/Version\/.* Safari\//.test(u) && !/Chrome\//.test(u)) browser = 'Safari'
  else if (/Safari\//.test(u) && !/Chrome\//.test(u)) browser = 'Safari'

  let os = ''
  if (/Windows NT/.test(u)) os = 'Windows'
  else if (/Mac OS X|Macintosh/.test(u)) os = 'macOS'
  else if (/Android/.test(u)) os = 'Android'
  else if (/iPhone|iPad|iPod/.test(u)) os = 'iOS'
  else if (/Linux/.test(u)) os = 'Linux'

  return os ? `${browser} · ${os}` : browser
}

export function formatSessionIp(ip: string | null | undefined): string {
  if (!ip?.trim()) return 'local'
  const t = ip.trim()
  if (t === '::1' || t === '127.0.0.1' || t === '::ffff:127.0.0.1') return 'local'
  return t
}
