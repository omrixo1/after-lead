import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { WifiOff } from 'lucide-react'

import {
 isApiDown,
 probeApiHealth,
 subscribeApiReachability,
} from '@/lib/api-reachability'
import { useI18n } from '@/lib/i18n'

/** Single top banner while the API circuit is open — no per-page red boxes. */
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
 if (document.visibilityState === 'visible') void probeApiHealth()
 }
 document.addEventListener('visibilitychange', onVis)
 return () => document.removeEventListener('visibilitychange', onVis)
 }, [down])

 if (!down) return null

 return (
 <div
 role="status"
 aria-live="polite"
 className="flex items-center justify-center gap-2 border-b border-tone-warning/80 bg-tone-warning px-3 py-2 text-[12.5px] font-medium text-tone-warning-fg border-tone-warning/20 bg-tone-warning/10 text-tone-warning"
 >
 <WifiOff className="size-3.5 shrink-0 opacity-80" aria-hidden />
 <span>{t('errors.apiDownBanner')}</span>
 </div>
 )
}
