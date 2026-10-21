import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { NavLink, matchPath, useLocation } from 'react-router-dom'

import { cn } from '@/lib/utils'

/**
 * Sous-navigation en arborescence (barre latérale principale et Réglages).
 *
 * Règles (maquette) :
 * - une ligne verticale fine (1 px) démarre juste sous l’icône du parent,
 *   alignée sur son centre horizontal ;
 * - seul l’enfant ACTIF reçoit un connecteur : la ligne tourne à angle
 *   arrondi vers la droite et se termine par une petite flèche contre
 *   l’enfant, qui porte un fond « pill » ;
 * - au survol d’un autre enfant, un second connecteur + pill apparaissent
 *   en plus ; la ligne descend alors jusqu’au plus bas des deux, puis
 *   s’efface en 120 ms à la sortie ;
 * - aucun connecteur ni ligne quand rien n’est actif ni survolé, et la
 *   ligne ne dépasse jamais l’enfant connecté le plus bas.
 *
 * Rendu : un seul SVG superposé, recalculé depuis les positions réelles
 * des éléments (aucune bordure par enfant).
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

const ELBOW_RADIUS = 6
const ARROW_LEN = 6
const ARROW_HALF = 3.2
const HOVER_FADE_MS = 120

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
      setHoverFading(true)
      fadeTimer.current = window.setTimeout(() => {
        setHoverId(null)
        setHoverFading(false)
        fadeTimer.current = null
      }, HOVER_FADE_MS)
    }
  }, [])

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
    const lineX = iRect.left + iRect.width / 2 - cRect.left
    const startY = iRect.bottom - cRect.top + 6

    const elbows: Elbow[] = []
    const addElbow = (id: string | null, kind: Elbow['kind']) => {
      if (!id) return
      const el = itemsRef.current.get(id)
      if (!el) return
      const r = el.getBoundingClientRect()
      if (r.height === 0) return
      const edge = rtl ? r.right - cRect.left : r.left - cRect.left
      elbows.push({
        y: r.top + r.height / 2 - cRect.top,
        tipX: rtl ? edge + 4 : edge - 4,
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
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [measure])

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
            <path
              d={`M ${geometry.lineX} ${geometry.startY} L ${geometry.lineX} ${geometry.endY}`}
              stroke="currentColor"
              strokeWidth="1"
            />
            {geometry.elbows.map((elbow) => {
              const s = geometry.rtl ? -1 : 1
              const baseX = elbow.tipX - s * ARROW_LEN
              const d =
                `M ${geometry.lineX} ${elbow.y - ELBOW_RADIUS} ` +
                `Q ${geometry.lineX} ${elbow.y} ${geometry.lineX + s * ELBOW_RADIUS} ${elbow.y} ` +
                `L ${baseX} ${elbow.y}`
              return (
                <g
                  key={elbow.kind}
                  style={
                    elbow.kind === 'hover'
                      ? {
                          opacity: hoverFading ? 0 : 1,
                          transition: `opacity ${HOVER_FADE_MS}ms ease`,
                        }
                      : undefined
                  }
                >
                  <path d={d} stroke="currentColor" strokeWidth="1" />
                  <polygon
                    points={`${elbow.tipX},${elbow.y} ${baseX},${elbow.y - ARROW_HALF} ${baseX},${elbow.y + ARROW_HALF}`}
                    fill="currentColor"
                  />
                </g>
              )
            })}
          </svg>
        ) : null}
      </div>
    </NavTreeContext.Provider>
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
