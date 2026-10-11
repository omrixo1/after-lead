import { useEffect, useRef, useState, type ReactElement } from 'react'
import { ResponsiveContainer } from 'recharts'

import { cn } from '@/lib/utils'

type ChartBoxProps = {
  className?: string
  children: ReactElement
}

/**
 * Évite l’avertissement Recharts width(-1)/height(-1) quand le parent n’a pas encore de taille (flex, onglet masqué).
 */
export function ChartBox({ className, children }: ChartBoxProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const measure = () => {
      const w = Math.floor(el.clientWidth)
      const h = Math.floor(el.clientHeight)
      if (w > 0 && h > 0) setSize({ w, h })
    }

    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <div ref={ref} className={cn('w-full min-w-0', className)}>
      {size ? (
        <ResponsiveContainer width={size.w} height={size.h} minWidth={0} minHeight={0}>
          {children}
        </ResponsiveContainer>
      ) : null}
    </div>
  )
}
