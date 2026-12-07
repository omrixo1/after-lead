import { memo, type ReactNode } from 'react'
import { useNowTick } from '@/hooks/use-now-tick'
import { useI18n } from '@/lib/i18n'
import { formatRelativeAgo } from '@/lib/relative-ago'

/** « à l’instant » / « il y a N min » that ticks on its own (10 s, paused while hidden). */
export const RelativeTime = memo(function RelativeTime({
  since,
  children,
}: {
  since: number
  children?: (label: string) => ReactNode
}) {
  const { locale } = useI18n()
  const now = useNowTick()
  const label = formatRelativeAgo(since, locale, Math.max(now, since))
  return <>{children ? children(label) : label}</>
})

/** « Mis à jour il y a N s / N min », 10 s steps. */
export const UpdatedAgo = memo(function UpdatedAgo({ since }: { since: number }) {
  const { t } = useI18n()
  const now = useNowTick()
  const secs = Math.max(0, Math.floor((now - since) / 1000))
  return (
    <>
      {secs < 60
        ? t('orders.updatedAgo', { count: Math.floor(secs / 10) * 10 })
        : t('orders.updatedAgoMin', { count: Math.floor(secs / 60) })}
    </>
  )
})
