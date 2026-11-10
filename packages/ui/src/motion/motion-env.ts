import { useEffect, useState } from 'react'

/**
 * Les animations sont désactivées dans les tests (régression visuelle stable)
 * et quand l’utilisateur demande des animations réduites :
 * - réglage Apparence « Animations réduites » → `data-motion="reduced"` sur <html> ;
 * - préférence système `prefers-reduced-motion` (sauf si l’app force `data-motion="normal"`).
 */
export function isMotionTestEnv(): boolean {
  try {
    const env = (import.meta as unknown as { env?: Record<string, unknown> }).env
    if (env && (env.MODE === 'test' || env.VITEST)) return true
  } catch {
    /* ignore */
  }
  return false
}

function computeEnabled(): boolean {
  if (typeof window === 'undefined') return false
  if (isMotionTestEnv()) return false
  const root = document.documentElement
  if (root.dataset.motion === 'reduced') return false
  if (root.dataset.motion !== 'normal') {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
    } catch {
      /* ignore */
    }
  }
  return true
}

/** Vrai quand <html dir="rtl"> (arabe) : les glissements latéraux sont inversés. */
export function useIsRtl(): boolean {
  const [rtl, setRtl] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.dir === 'rtl',
  )
  useEffect(() => {
    const sync = () => setRtl(document.documentElement.dir === 'rtl')
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['dir'] })
    return () => observer.disconnect()
  }, [])
  return rtl
}

/** Vrai si les animations Motion peuvent jouer (sinon tout est instantané / opacité seule). */
export function useMotionEnabled(): boolean {
  const [enabled, setEnabled] = useState<boolean>(() => computeEnabled())

  useEffect(() => {
    const update = () => setEnabled(computeEnabled())
    update()
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    mq.addEventListener('change', update)
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-motion'],
    })
    return () => {
      mq.removeEventListener('change', update)
      observer.disconnect()
    }
  }, [])

  return enabled
}
