import { Pin } from 'lucide-react'

import type { AgentTier } from '@/lib/confirmation-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const TIER_CLASS: Record<AgentTier, string> = {
  A: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200',
  B: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200',
  C: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
  N: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400',
}

type Props = {
  tier: AgentTier
  score?: number | null
  confirmRate?: number | null
  deliveryRate?: number | null
  handled?: number | null
  pinned?: boolean
  /** Affiche aussi le score à côté de la lettre. */
  showScore?: boolean
}

/** Badge de niveau agent (A/B/C/neutre) — détails du score au survol. */
export function AgentTierBadge({
  tier,
  score,
  confirmRate,
  deliveryRate,
  handled,
  pinned,
  showScore = false,
}: Props) {
  const { t } = useI18n()
  const pct = (v: number | null | undefined) =>
    v == null ? '—' : `${Math.round(v * 100)}%`
  const lines = [
    t(`agents.tier.${tier.toLowerCase()}` as 'agents.tier.a'),
    score != null ? t('agents.tier.score', { score: Math.round(score) }) : null,
    confirmRate != null || deliveryRate != null
      ? `${t('agents.tier.confirmation', { rate: pct(confirmRate) })} · ${t('agents.tier.delivery', { rate: pct(deliveryRate) })}`
      : null,
    handled != null ? t('agents.tier.handled', { count: handled }) : null,
    pinned ? t('agents.tier.pinned') : null,
  ].filter(Boolean)
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold',
        TIER_CLASS[tier],
      )}
      title={lines.join('\n')}
    >
      {tier === 'N' ? '—' : tier}
      {showScore && score != null ? (
        <span className={cn('font-medium tabular-nums opacity-80')}>{Math.round(score)}</span>
      ) : null}
      {pinned ? <Pin className="size-2.5" aria-hidden /> : null}
    </span>
  )
}
