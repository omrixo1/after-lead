import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { WifiOff } from 'lucide-react'

import { Banner } from '@/components/ui/banner'
import {
  isApiDown,
  markApiReachable,
  markApiUnreachable,
  probeApiHealth,
  subscribeApiReachability,
} from '@/lib/api-reachability'
import { useI18n } from '@/lib/i18n'

/** Single top banner while the API circuit is open — no dismiss (live outage). */
export function ApiDownBanner() {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const [down, setDown] = useState(() => isApiDown())
  const wasDown = useRef(down)

  useEffect(
    () =>
      subscribeApiReachability(() => {
        const next = isApiDown()
        if (wasDown.current && !next) {
          void queryClient.invalidateQueries({ refetchType: 'active' })
        }
        wasDown.current = next
        setDown(next)
      }),
    [queryClient],
  )

  useEffect(() => {
    if (!down) return
    const onVis = () => {
      if (document.visibilityState !== 'visible') return
      void probeApiHealth().then((ok) => {
        if (ok) markApiReachable()
        else markApiUnreachable()
      })
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [down])

  return (
    <Banner
      open={down}
      tone="warning"
      icon={WifiOff}
      title={t('errors.apiDownBanner')}
      role="status"
      className="rounded-none px-3 py-2"
    />
  )
}
