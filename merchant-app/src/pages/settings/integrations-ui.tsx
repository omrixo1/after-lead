import { APP_LOGO_SRC, appLogoBg } from '@/lib/apps-logos'
import { useI18n } from '@/lib/i18n'
import {
 connectionStatusLabelKey,
 formatActionRequiredLine,
 inferActionRequiredReason,
 toDisplayStatus,
 type ActionRequiredReason,
 type ConnectionDisplayStatus,
} from '@/lib/integration-status'
import type { IntegrationStatus } from '@/lib/integrations-api'
import { cn } from '@/lib/utils'

export function IntegrationStatusPill({
 status,
 label,
 reason,
 lastError,
 missingCredentials,
}: {
 status: IntegrationStatus | ConnectionDisplayStatus
 /** Override the whole pill text when needed. */
 label?: string
 reason?: ActionRequiredReason | null
 lastError?: string | null
 missingCredentials?: boolean
}) {
 const { t } = useI18n()
 const display = toDisplayStatus(status)
 const inferred =
 reason ??
 (display === 'action_required'
 ? inferActionRequiredReason({ lastError, missingCredentials })
 : null)
 const text =
 label ??
 (display === 'action_required' && inferred
 ? formatActionRequiredLine(t, inferred)
 : t(connectionStatusLabelKey(display)))
 return (
 <span
 className={cn(
 'inline-flex rounded-full px-2 py-0.5 text-body-xs',
 display === 'connected' &&
 'bg-tone-success text-tone-success-fg bg-tone-success/10 text-tone-success',
 display === 'action_required' &&
 'bg-tone-warning text-tone-warning-fg bg-tone-warning/10 text-tone-warning',
 display === 'disconnected' &&
 'bg-fill text-ink-secondary bg-surface/[0.06] text-ink-disabled',
 )}
 title={lastError?.trim() || undefined}
 >
 {text}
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
 'inline-flex shrink-0 items-center justify-center overflow-hidden border border-default border-default',
 box,
 appLogoBg(provider),
 soon && 'bg-fill grayscale bg-surface-0',
 )}
 >
 <img src={src} alt="" className="size-full object-contain" loading="lazy" />
 </span>
 )
 }
 return (
 <span
 className={cn(
 'inline-flex shrink-0 items-center justify-center border border-default bg-fill font-medium text-ink border-default bg-surface-0 text-ink-disabled',
 box,
 size === 'lg' ? 'text-heading-lg' : 'text-body-xs',
 )}
 >
 {displayName.slice(0, 2).toUpperCase()}
 </span>
 )
}
