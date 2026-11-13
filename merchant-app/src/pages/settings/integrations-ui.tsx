import { APP_LOGO_SRC, appLogoBg } from '@/lib/apps-logos'
import { useI18n, type MessageKey } from '@/lib/i18n'
import type { IntegrationStatus } from '@/lib/integrations-api'
import { cn } from '@/lib/utils'

const STATUS_LABEL: Record<IntegrationStatus, MessageKey> = {
  connected: 'settings.integrations.status.connected',
  action_required: 'settings.integrations.status.action_required',
  pending: 'settings.integrations.status.pending',
  disconnected: 'settings.integrations.status.disconnected',
}

export function IntegrationStatusPill({ status, label }: { status: IntegrationStatus; label?: string }) {
  const { t } = useI18n()
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium',
        status === 'connected' &&
          'bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300',
        status === 'action_required' &&
          'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
        status === 'pending' &&
          'bg-neutral-100 text-neutral-600 dark:bg-white/[0.06] dark:text-neutral-300',
        status === 'disconnected' &&
          'bg-neutral-100 text-neutral-500 dark:bg-white/[0.06] dark:text-neutral-400',
      )}
    >
      {label ?? t(STATUS_LABEL[status])}
    </span>
  )
}

/** Logo d’intégration : image du registre, sinon avatar aux initiales. */
export function IntegrationLogo({
  provider,
  displayName,
  logo,
  soon,
  size = 'lg',
}: {
  provider: string
  displayName: string
  logo?: string
  soon?: boolean
  size?: 'lg' | 'sm'
}) {
  const src = APP_LOGO_SRC[provider] || logo
  const box = size === 'lg' ? 'size-14 rounded-2xl p-2.5' : 'size-8 rounded-lg p-1'
  if (src) {
    return (
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center overflow-hidden border border-black/5 dark:border-white/10',
          box,
          appLogoBg(provider),
          soon && 'bg-neutral-100 grayscale dark:bg-neutral-900',
        )}
      >
        <img src={src} alt="" className="size-full object-contain" loading="lazy" />
      </span>
    )
  }
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center border border-black/5 bg-neutral-100 font-semibold text-neutral-600 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300',
        box,
        size === 'lg' ? 'text-[15px]' : 'text-[11px]',
      )}
    >
      {displayName.slice(0, 2).toUpperCase()}
    </span>
  )
}
