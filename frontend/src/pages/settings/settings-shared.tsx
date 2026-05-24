import { SkeletonCard, SkeletonListRow, SkeletonText } from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils'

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

export function SettingsTabSkeleton() {
  return (
    <article className="rounded-xl border border-[#E5E7EB] bg-white p-6 dark:border-border dark:bg-card">
      <SkeletonText lines={2} className="max-w-md" />
      <div className="mt-6 space-y-4">
        <SkeletonCard />
        <SkeletonListRow />
        <SkeletonListRow />
      </div>
    </article>
  )
}
