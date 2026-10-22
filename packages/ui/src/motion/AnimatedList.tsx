import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { useMotionEnabled } from './motion-env'
import { MOTION_DURATION, MOTION_EASE } from './tokens'

/**
 * Liste animée partagée : entrée en fondu + glissement (transform/opacity),
 * sortie qui s’effondre via `layout` (pas d’animation width/height manuelle).
 * L’interaction n’est jamais bloquée : les sorties jouent en parallèle.
 */
export function AnimatedList({ children }: { children: ReactNode }) {
  return <AnimatePresence initial={false}>{children}</AnimatePresence>
}

export function AnimatedItem({
  itemKey,
  children,
  className,
  highlight = false,
}: {
  itemKey: string
  children: ReactNode
  className?: string
  /** Pulsation douce d’arrière-plan (nouvelle ligne temps réel, 1,2 s). */
  highlight?: boolean
}) {
  const enabled = useMotionEnabled()
  return (
    <motion.div
      key={itemKey}
      layout="position"
      className={className}
      initial={enabled ? { opacity: 0, y: -6 } : false}
      animate={{ opacity: 1, y: 0 }}
      exit={
        enabled
          ? { opacity: 0, transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.exit } }
          : { opacity: 0, transition: { duration: 0 } }
      }
      transition={
        enabled
          ? { duration: MOTION_DURATION.base, ease: MOTION_EASE.standard }
          : { duration: 0 }
      }
      data-highlight={highlight || undefined}
      style={highlight ? { animation: 'motion-highlight 1.2s ease-out' } : undefined}
    >
      {children}
    </motion.div>
  )
}

/**
 * Détecte les ids nouvellement apparus entre deux rendus (flux temps réel).
 * Le premier rendu ne marque rien (pas d’animation au chargement initial),
 * les ids « frais » sont purgés après `ttlMs`.
 */
export function useFreshIds(ids: string[], ttlMs = 1300, maxFresh = 5): Set<string> {
  const seenRef = useRef<Set<string> | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const idsKey = ids.join(',')

  useEffect(() => {
    const current = new Set(idsKey ? idsKey.split(',') : [])
    if (seenRef.current === null) {
      seenRef.current = current
      return
    }
    const added = [...current].filter((id) => !seenRef.current!.has(id))
    seenRef.current = current
    // Au-delà du seuil, c’est un changement de contexte (filtre, onglet) :
    // on ne marque rien pour éviter une cascade d’animations.
    if (added.length === 0 || added.length > maxFresh) return
    setFresh((prev) => new Set([...prev, ...added]))
    const timer = window.setTimeout(() => {
      setFresh((prev) => {
        const next = new Set(prev)
        for (const id of added) next.delete(id)
        return next
      })
    }, ttlMs)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, ttlMs])

  return fresh
}
