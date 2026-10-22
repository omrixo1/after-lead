import { animate } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

import { useMotionEnabled } from './motion-env'

/**
 * Compteur animé (KPI) : interpole vers la nouvelle valeur en 400 ms.
 * Animations réduites ou premier rendu : valeur immédiate.
 */
export function TweenNumber({
  value,
  format,
  className,
}: {
  value: number
  format?: (n: number) => string
  className?: string
}) {
  const enabled = useMotionEnabled()
  const [display, setDisplay] = useState(value)
  const currentRef = useRef(value)
  const firstRef = useRef(true)

  useEffect(() => {
    if (!enabled || firstRef.current) {
      firstRef.current = false
      currentRef.current = value
      setDisplay(value)
      return
    }
    const controls = animate(currentRef.current, value, {
      duration: 0.4,
      ease: [0.2, 0, 0, 1],
      onUpdate: (v) => {
        currentRef.current = v
        setDisplay(v)
      },
    })
    return () => controls.stop()
  }, [value, enabled])

  const fmt = format ?? ((n: number) => String(Math.round(n)))
  return <span className={className}>{fmt(display)}</span>
}
