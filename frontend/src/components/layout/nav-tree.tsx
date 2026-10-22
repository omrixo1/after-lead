import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { NavLink, matchPath, useLocation } from 'react-router-dom'

import { MOTION_INSTANT, MOTION_TRANSITION, useMotionEnabled } from '@afterlead/ui'
import { cn } from '@/lib/utils'

/**
 * Sous-navigation en arborescence (barre latérale principale et Réglages).
 *
 * Règles (maquette) :
 * - une ligne verticale fine démarre juste sous l’icône du parent,
 *   alignée sur son centre horizontal ;
 * - seul l’enfant ACTIF reçoit un connecteur : la ligne tourne à angle
 *   arrondi vers la droite et se termine par un petit chevron ouvert
 *   contre l’enfant, qui porte un fond « pill » ;
 * - au survol d’un autre enfant, un second connecteur + pill apparaissent
 *   en plus ; la ligne descend alors jusqu’au plus bas des deux, puis
 *   s’efface en 120 ms à la sortie ;
 * - aucun connecteur ni ligne quand rien n’est actif ni survolé, et la
 *   ligne ne dépasse jamais l’enfant connecté le plus bas.
 *
 * Rendu : un seul SVG superposé, recalculé depuis les positions réelles
 * des éléments. Chaque connecteur est UN seul path SVG (verticale →
 * coude quadratique rayon 8 → horizontale → chevron en deux traits),
 * stroke 1.25 px aux extrémités arrondies, coordonnées arrondies au
 * demi-pixel pour un trait net en 1x comme en Retina.
 */

type Elbow = { y: number; tipX: number; kind: 'active' | 'hover' }

type Geometry = {
  lineX: number
  startY: number
  endY: number
  elbows: Elbow[]
  rtl: boolean
}

type NavTreeContextValue = {
  register: (id: string, el: HTMLElement | null) => void
  reportActive: (id: string, active: boolean) => void
  reportHover: (id: string | null) => void
}

const NavTreeContext = createContext<NavTreeContextValue | null>(null)

const ELBOW_RADIUS = 8
/** Chevron ouvert : deux traits d’environ 4–5 px depuis la pointe. */
const CHEVRON_DX = 4
const CHEVRON_DY = 2.8
/** Écart entre la pointe du chevron et le bord de la pill. */
const TIP_GAP = 6
const HOVER_FADE_MS = 120
const HOVER_DRAW_MS = 180

/** Arrondi au demi-pixel le plus proche (trait net 1x / Retina). */
const snapHalf = (v: number) => Math.round(v * 2) / 2

export function NavTreeGroup({
  anchorRef,
  className,
  svgClassName,
  children,
}: {
  /** Élément parent (sa première icône sert d’ancre à la ligne). */
  anchorRef: RefObject<HTMLElement | null>
  className?: string
  /** Couleur de la ligne (currentColor du SVG). */
  svgClassName?: string
  children: ReactNode
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const itemsRef = useRef(new Map<string, HTMLElement>())
  const [activeId, setActiveId] = useState<string | null>(null)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [hoverFading, setHoverFading] = useState(false)
  const fadeTimer = useRef<number | null>(null)
  const [geometry, setGeometry] = useState<Geometry | null>(null)
  const geometryRef = useRef<Geometry | null>(null)
  const reducedMotion = useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false,
  )

  const publishGeometry = useCallback((next: Geometry | null) => {
    const prev = geometryRef.current
    const same =
      prev === next ||
      (prev !== null &&
        next !== null &&
        prev.lineX === next.lineX &&
        prev.startY === next.startY &&
        prev.endY === next.endY &&
        prev.rtl === next.rtl &&
        prev.elbows.length === next.elbows.length &&
        prev.elbows.every(
          (e, i) => e.y === next.elbows[i]?.y && e.tipX === next.elbows[i]?.tipX && e.kind === next.elbows[i]?.kind,
        ))
    if (same) return
    geometryRef.current = next
    setGeometry(next)
  }, [])

  const register = useCallback((id: string, el: HTMLElement | null) => {
    if (el) itemsRef.current.set(id, el)
    else itemsRef.current.delete(id)
  }, [])

  const reportActive = useCallback((id: string, active: boolean) => {
    setActiveId((current) => {
      if (active) return current === id ? current : id
      return current === id ? null : current
    })
  }, [])

  const reportHover = useCallback((id: string | null) => {
    if (fadeTimer.current) {
      window.clearTimeout(fadeTimer.current)
      fadeTimer.current = null
    }
    if (id) {
      setHoverFading(false)
      setHoverId(id)
    } else {
      // Disparition en fondu (120 ms) avant retrait du connecteur.
      const fadeMs = reducedMotion ? 0 : HOVER_FADE_MS
      if (fadeMs === 0) {
        setHoverId(null)
        setHoverFading(false)
        return
      }
      setHoverFading(true)
      fadeTimer.current = window.setTimeout(() => {
        setHoverId(null)
        setHoverFading(false)
        fadeTimer.current = null
      }, fadeMs)
    }
  }, [reducedMotion])

  useEffect(
    () => () => {
      if (fadeTimer.current) window.clearTimeout(fadeTimer.current)
    },
    [],
  )

  const measure = useCallback(() => {
    const container = containerRef.current
    const anchor = anchorRef.current
    if (!container || !anchor) {
      publishGeometry(null)
      return
    }
    const cRect = container.getBoundingClientRect()
    if (cRect.width === 0 || cRect.height === 0) {
      publishGeometry(null)
      return
    }
    const icon = anchor.querySelector('svg') ?? anchor
    const iRect = icon.getBoundingClientRect()
    const rtl = getComputedStyle(container).direction === 'rtl'
    // Centré exactement sous l’icône parente, arrondi au demi-pixel.
    const lineX = snapHalf(iRect.left + iRect.width / 2 - cRect.left)
    const startY = snapHalf(iRect.bottom - cRect.top + 6)
    const s = rtl ? -1 : 1

    const elbows: Elbow[] = []
    const addElbow = (id: string | null, kind: Elbow['kind']) => {
      if (!id) return
      const el = itemsRef.current.get(id)
      if (!el) return
      const r = el.getBoundingClientRect()
      if (r.height === 0) return
      const edge = rtl ? r.right - cRect.left : r.left - cRect.left
      elbows.push({
        // Centré verticalement sur le texte de l’élément, demi-pixel.
        y: snapHalf(r.top + r.height / 2 - cRect.top),
        // Pointe du chevron 6 px avant la pill.
        tipX: snapHalf(edge - s * TIP_GAP),
        kind,
      })
    }
    addElbow(activeId, 'active')
    if (hoverId && hoverId !== activeId) addElbow(hoverId, 'hover')
    if (elbows.length === 0) {
      publishGeometry(null)
      return
    }
    publishGeometry({
      lineX,
      startY,
      endY: Math.max(...elbows.map((e) => e.y)),
      elbows,
      rtl,
    })
  }, [activeId, anchorRef, hoverId, publishGeometry])

  // Mesures : à chaque rendu, sur redimensionnement du conteneur
  // (ouvertures/fermetures animées comprises) et de la fenêtre.
  useLayoutEffect(measure)
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const observer = new ResizeObserver(() => measure())
    observer.observe(container)
    if (anchorRef.current) observer.observe(anchorRef.current)
    window.addEventListener('resize', measure)
    // Chargement des polices : les métriques changent, on recalcule.
    let cancelled = false
    document.fonts?.ready.then(() => {
      if (!cancelled) measure()
    }).catch(() => undefined)
    return () => {
      cancelled = true
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [measure, anchorRef])

  const ctx: NavTreeContextValue = { register, reportActive, reportHover }

  return (
    <NavTreeContext.Provider value={ctx}>
      <div ref={containerRef} className={cn('relative', className)}>
        {children}
        {geometry ? (
          <svg
            aria-hidden
            className={cn(
              'pointer-events-none absolute inset-0 h-full w-full overflow-visible',
              svgClassName,
            )}
            fill="none"
          >
            {geometry.elbows.map((elbow) => {
              const s = geometry.rtl ? -1 : 1
              const x = geometry.lineX
              // Rayon 8 px, borné par la place disponible.
              const r = Math.min(
                ELBOW_RADIUS,
                Math.abs(elbow.tipX - x),
                Math.max(0, elbow.y - geometry.startY),
              )
              // UN seul path par connecteur : verticale → coude
              // quadratique → horizontale → chevron ouvert (2 traits).
              const d =
                `M ${x} ${geometry.startY} ` +
                `L ${x} ${elbow.y - r} ` +
                `Q ${x} ${elbow.y} ${x + s * r} ${elbow.y} ` +
                `L ${elbow.tipX} ${elbow.y} ` +
                `M ${elbow.tipX} ${elbow.y} L ${elbow.tipX - s * CHEVRON_DX} ${elbow.y - CHEVRON_DY} ` +
                `M ${elbow.tipX} ${elbow.y} L ${elbow.tipX - s * CHEVRON_DX} ${elbow.y + CHEVRON_DY}`
              const isHover = elbow.kind === 'hover'
              return (
                <path
                  // Clé par item survolé : remonte le path et relance
                  // l’animation de tracé (keyframes navtree-draw).
                  key={isHover ? `hover-${hoverId}` : elbow.kind}
                  d={d}
                  className={
                    isHover
                      ? 'stroke-neutral-500'
                      : 'stroke-neutral-600 dark:stroke-neutral-300'
                  }
                  strokeWidth={1.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  shapeRendering="geometricPrecision"
                  pathLength={isHover ? 1 : undefined}
                  style={
                    isHover
                      ? {
                          opacity: hoverFading ? 0 : 1,
                          strokeDasharray: 1,
                          strokeDashoffset: 0,
                          animation: reducedMotion
                            ? 'none'
                            : `navtree-draw ${HOVER_DRAW_MS}ms ease-out`,
                          transition: reducedMotion
                            ? 'none'
                            : `opacity ${HOVER_FADE_MS}ms ease`,
                        }
                      : undefined
                  }
                />
              )
            })}
          </svg>
        ) : null}
      </div>
    </NavTreeContext.Provider>
  )
}

/**
 * Zone dépliable des enfants d’un groupe de navigation : hauteur animée
 * par le système de mouvement (180 ms, courbe standard), contenu coupé
 * pendant l’animation. Le `NavTreeGroup` enfant continue de mesurer ses
 * connecteurs pendant le mouvement (ResizeObserver). En mouvement
 * réduit, l’ouverture est instantanée. Pas d’animation au premier rendu
 * (`initial={false}` sur AnimatePresence et le div).
 */
export function NavTreeCollapse({
  open,
  children,
}: {
  open: boolean
  children: ReactNode
}) {
  const enabled = useMotionEnabled()
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          key="nav-tree-collapse"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={enabled ? MOTION_TRANSITION.base : MOTION_INSTANT}
          style={{ overflow: 'hidden' }}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}

export function NavTreeLink({
  to,
  end,
  className,
  activeClassName,
  hoverClassName,
  children,
}: {
  to: string
  end?: boolean
  className?: string
  activeClassName?: string
  hoverClassName?: string
  children: ReactNode
}) {
  const ctx = useContext(NavTreeContext)
  const location = useLocation()
  const isActive = Boolean(matchPath({ path: to, end: Boolean(end) }, location.pathname))
  const [hovered, setHovered] = useState(false)

  useEffect(() => {
    ctx?.reportActive(to, isActive)
  }, [ctx, to, isActive])

  return (
    <NavLink
      to={to}
      end={end}
      ref={(el) => ctx?.register(to, el)}
      onMouseEnter={() => {
        setHovered(true)
        ctx?.reportHover(to)
      }}
      onMouseLeave={() => {
        setHovered(false)
        ctx?.reportHover(null)
      }}
      className={cn(
        className,
        isActive && activeClassName,
        hovered && !isActive && hoverClassName,
      )}
    >
      {children}
    </NavLink>
  )
}
