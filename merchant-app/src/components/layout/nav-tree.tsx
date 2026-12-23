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
import { ChevronDown } from 'lucide-react'
import { NavLink, matchPath, useLocation } from 'react-router-dom'

import { Button, useMotionEnabled } from '@afterlead/ui'

import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'

/**
 * Sous-navigation en arborescence (barre latérale principale et Réglages).
 *
 * Géométrie via variables CSS partagées (--trunk-x, --pill-x, --radius) :
 * le SVG et le padding des enfants utilisent les mêmes constantes, pas des
 * guesses. Coude = moignon vertical + courbe r=8 + horizontal jusqu’à
 * pillX − 2 (touche la pastille). Pas de flèche.
 */

type ItemGeometry = {
  id: string
  /** Centre vertical de la pastille. */
  y: number
  /** Bord gauche (LTR) / droit (RTL) de la pastille. */
  pillX: number
  top: number
  left: number
  width: number
  height: number
}

type Geometry = {
  trunkX: number
  startY: number
  /** Y du début de coude de l’enfant le plus bas (fin du tronc). */
  maxY: number
  pillX: number
  radius: number
  rtl: boolean
  items: ItemGeometry[]
}

type NavTreeContextValue = {
  register: (id: string, el: HTMLElement | null) => void
  reportActive: (id: string, active: boolean) => void
}

const NavTreeContext = createContext<NavTreeContextValue | null>(null)

/** Rayon du coude (px). */
const RADIUS = 8
/** Le horizontal s’arrête 2 px avant le bord de la pastille. */
const TIP_GAP = 2
/**
 * Longueur minimale du segment droit après la courbe.
 * → pillX = trunkX + RADIUS + HORIZONTAL_RUN + TIP_GAP
 */
const HORIZONTAL_RUN = 14
/** Shopify 2026 §6 — sub-item indent on dark sidebar (px). */
const DARK_SUBITEM_INDENT_PX = 28
const BEZIER_K = 0.45
const PILL_MS = 160
const LINE_IN_MS = 180
const LINE_OUT_MS = 120
const LINE_EASE = 'var(--motion-ease-enter)'

const snapHalf = (v: number) => Math.round(v * 2) / 2
const snapCenter = (v: number) => Math.round(v - 0.5) + 0.5

/** Y de départ du coude (moignon) pour un enfant. */
function elbowStartY(cy: number, radius: number) {
  return cy - radius - 2
}

/**
 * M trunkX (cy − r − 2)
 * V (cy − r)
 * C … → (trunkX ± r, cy)
 * H (pillX ∓ 2)
 */
function elbowPath(geo: Geometry, item: ItemGeometry): string {
  const s = geo.rtl ? -1 : 1
  const x = geo.trunkX
  const cy = item.y
  const r = geo.radius
  const k = r * BEZIER_K
  const tipX = item.pillX - s * TIP_GAP
  return (
    `M ${x} ${elbowStartY(cy, r)} ` +
    `V ${cy - r} ` +
    `C ${x} ${cy - r * BEZIER_K} ${x + s * k} ${cy} ${x + s * r} ${cy} ` +
    `H ${tipX}`
  )
}

export function NavTreeGroup({
  anchorRef,
  open = true,
  className,
  svgClassName,
  pillClassName,
  tone = 'auto',
  children,
}: {
  /** Élément parent (sa première icône sert d’ancre à la ligne). */
  anchorRef: RefObject<HTMLElement | null>
  /**
   * Ouverture du groupe. À `false`, les connecteurs sont masqués tout de
   * suite (sans attendre la fin de l’animation de repli des enfants —
   * sinon la ligne reste un instant après le collapse).
   */
  open?: boolean
  className?: string
  /** Classes du SVG porteur des traits (teinte gérée par `.navtree-lines`). */
  svgClassName?: string
  /** Fond de la pastille de survol glissante (défaut : clair/sombre auto). */
  pillClassName?: string
  /** `dark` : surface toujours sombre (sidebar principale) ; `auto` : suit le thème. */
  tone?: 'auto' | 'dark'
  children: ReactNode
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const itemsRef = useRef(new Map<string, HTMLElement>())
  const pathsRef = useRef(new Map<string, SVGPathElement>())
  const pathLenRef = useRef(new Map<string, number>())
  const lineRef = useRef<SVGPathElement | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const pillRef = useRef<HTMLDivElement | null>(null)
  const hoverIdRef = useRef<string | null>(null)
  const pillShownRef = useRef(false)
  const lineRatioRef = useRef(0)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [geometry, setGeometry] = useState<Geometry | null>(null)
  const geometryRef = useRef<Geometry | null>(null)
  const activeIdRef = useRef<string | null>(null)
  useLayoutEffect(() => {
    activeIdRef.current = activeId
  }, [activeId])
  const motionEnabled = useMotionEnabled()

  const publishGeometry = useCallback((next: Geometry | null) => {
    const prev = geometryRef.current
    const same =
      prev === next ||
      (prev !== null &&
        next !== null &&
        prev.trunkX === next.trunkX &&
        prev.startY === next.startY &&
        prev.maxY === next.maxY &&
        prev.pillX === next.pillX &&
        prev.radius === next.radius &&
        prev.rtl === next.rtl &&
        prev.items.length === next.items.length &&
        prev.items.every((it, i) => {
          const n = next.items[i]
          return (
            n !== undefined &&
            it.id === n.id &&
            it.y === n.y &&
            it.pillX === n.pillX &&
            it.top === n.top &&
            it.left === n.left &&
            it.width === n.width &&
            it.height === n.height
          )
        }))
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

  const location = useLocation()
  useEffect(() => {
    setActiveId((current) => {
      if (!current) return current
      const el = itemsRef.current.get(current)
      if (!el || el.getAttribute('aria-current') !== 'page') return null
      return current
    })
  }, [location.pathname])

  const measure = useCallback(() => {
    if (!open) {
      publishGeometry(null)
      return
    }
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
    const s = rtl ? -1 : 1

    // --trunk-x : centre horizontal de l’icône du groupe.
    const trunkX = snapCenter(iRect.left + iRect.width / 2 - cRect.left)
    // --pill-x : bord pastille (§6 : 28 px sur sidebar sombre, sinon tronc + coude).
    const pillX =
      tone === 'dark'
        ? snapHalf(DARK_SUBITEM_INDENT_PX)
        : snapHalf(trunkX + s * (RADIUS + HORIZONTAL_RUN + TIP_GAP))
    const startY = snapHalf(iRect.bottom - cRect.top + 4)

    // Variables partagées SVG ↔ padding enfants (pas de guesses).
    container.style.setProperty('--trunk-x', `${trunkX}px`)
    container.style.setProperty(
      '--pill-x',
      `${rtl ? snapHalf(cRect.width - pillX) : pillX}px`,
    )
    container.style.setProperty('--radius', `${RADIUS}px`)

    const items: ItemGeometry[] = []
    for (const [id, el] of itemsRef.current) {
      const r = el.getBoundingClientRect()
      if (r.height === 0) continue
      items.push({
        id,
        y: snapCenter(r.top + r.height / 2 - cRect.top),
        // Toujours la constante partagée (pas le left mesuré, qui dépend du pad).
        pillX,
        top: snapHalf(r.top - cRect.top),
        left: snapHalf(r.left - cRect.left),
        width: snapHalf(r.width),
        height: snapHalf(r.height),
      })
    }
    if (items.length === 0) {
      publishGeometry(null)
      return
    }
    const maxY = Math.max(...items.map((it) => elbowStartY(it.y, RADIUS)))
    publishGeometry({
      trunkX,
      startY,
      maxY,
      pillX,
      radius: RADIUS,
      rtl,
      items,
    })
  }, [anchorRef, open, publishGeometry, tone])

  useLayoutEffect(() => {
    if (!open) {
      hoverIdRef.current = null
      pillShownRef.current = false
      lineRatioRef.current = 0
      if (pillRef.current) pillRef.current.style.opacity = '0'
      publishGeometry(null)
      return
    }
    measure()
  }, [measure, activeId, open, publishGeometry])

  useEffect(() => {
    if (!open) return
    const container = containerRef.current
    if (!container) return
    const observer = new ResizeObserver(() => measure())
    observer.observe(container)
    if (anchorRef.current) observer.observe(anchorRef.current)
    window.addEventListener('resize', measure)
    let cancelled = false
    if (document.fonts?.status === 'loading') {
      document.fonts.ready
        .then(() => {
          if (!cancelled) measure()
        })
        .catch(() => undefined)
    }
    return () => {
      cancelled = true
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [measure, anchorRef, open])

  /* ------- Survol : DOM direct, aucun setState ------- */

  const itemGeo = useCallback((id: string | null) => {
    if (!id) return undefined
    return geometryRef.current?.items.find((it) => it.id === id)
  }, [])

  const pathLength = useCallback((id: string, path: SVGPathElement) => {
    let len = pathLenRef.current.get(id)
    if (len == null || len === 0) {
      len = path.getTotalLength()
      pathLenRef.current.set(id, len)
    }
    return len
  }, [])

  const updateLine = useCallback(
    (animate = true) => {
      const line = lineRef.current
      const geo = geometryRef.current
      if (!line || !geo) return
      const active = itemGeo(activeIdRef.current)
      const hover = itemGeo(hoverIdRef.current)
      const lowest = [active, hover]
        .filter((it) => it !== undefined)
        .sort((a, b) => b.y - a.y)[0]
      const full = geo.maxY - geo.startY
      const targetY = lowest ? elbowStartY(lowest.y, geo.radius) : geo.startY
      const ratio =
        lowest && full > 0
          ? Math.min(1, Math.max(0, (targetY - geo.startY) / full))
          : 0
      const prev = lineRatioRef.current
      const growing = ratio >= prev
      const ms = growing ? LINE_IN_MS : LINE_OUT_MS
      line.style.transition =
        motionEnabled && animate
          ? `transform ${ms}ms ${LINE_EASE}, opacity ${ms}ms ${LINE_EASE}`
          : 'none'
      line.style.transformOrigin = `${geo.trunkX}px ${geo.startY}px`
      line.style.transform = `scaleY(${ratio})`
      line.style.opacity = lowest ? '1' : '0'
      lineRatioRef.current = ratio
    },
    [itemGeo, motionEnabled],
  )

  /** Dessine le coude (dashoffset → 0). Actif : déjà visible, no-op. */
  const showPath = useCallback(
    (id: string) => {
      if (id === activeIdRef.current) return
      const path = pathsRef.current.get(id)
      if (!path) return
      const len = pathLength(id, path)
      path.style.strokeDasharray = `${len}`
      path.style.transition = motionEnabled
        ? `stroke-dashoffset ${LINE_IN_MS}ms ${LINE_EASE}`
        : 'none'
      path.style.strokeDashoffset = '0'
    },
    [motionEnabled, pathLength],
  )

  /** Efface le coude (dashoffset → longueur). */
  const fadePath = useCallback(
    (id: string) => {
      if (id === activeIdRef.current) return
      const path = pathsRef.current.get(id)
      if (!path) return
      const len = pathLength(id, path)
      path.style.strokeDasharray = `${len}`
      path.style.transition = motionEnabled
        ? `stroke-dashoffset ${LINE_OUT_MS}ms ${LINE_EASE}`
        : 'none'
      path.style.strokeDashoffset = `${len}`
    },
    [motionEnabled, pathLength],
  )

  const setHover = useCallback(
    (id: string | null) => {
      const prev = hoverIdRef.current
      if (prev === id) return
      hoverIdRef.current = id
      if (prev && prev !== activeIdRef.current) fadePath(prev)

      const pill = pillRef.current
      const geo = itemGeo(id)
      if (!id || !geo || id === activeIdRef.current) {
        if (pill) pill.style.opacity = '0'
        pillShownRef.current = false
        updateLine()
        return
      }
      if (pill) {
        pill.style.width = `${geo.width}px`
        pill.style.height = `${geo.height}px`
        const transform = `translate(${geo.left}px, ${geo.top}px)`
        if (!pillShownRef.current) {
          pill.style.transition = 'none'
          pill.style.transform = transform
          pill.style.opacity = '1'
          void pill.offsetWidth
          pill.style.transition = motionEnabled
            ? `transform ${PILL_MS}ms ${LINE_EASE}, opacity ${LINE_IN_MS}ms ${LINE_EASE}`
            : 'none'
        } else {
          pill.style.transform = transform
          pill.style.opacity = '1'
        }
        pillShownRef.current = true
      }
      showPath(id)
      updateLine()
    },
    [fadePath, itemGeo, motionEnabled, showPath, updateLine],
  )

  // Sync structurelle : actifs visibles (dashoffset 0), autres repliés.
  useLayoutEffect(() => {
    const geo = geometryRef.current
    if (!geo) return
    pathLenRef.current.clear()
    for (const item of geo.items) {
      const path = pathsRef.current.get(item.id)
      if (!path) continue
      const isActive = item.id === activeId
      const isHovered = item.id === hoverIdRef.current
      const len = path.getTotalLength()
      pathLenRef.current.set(item.id, len)
      path.style.transition = 'none'
      path.style.strokeDasharray = `${len}`
      path.style.strokeDashoffset = isActive || isHovered ? '0' : `${len}`
      path.style.opacity = '1'
    }
    const pill = pillRef.current
    const hoverGeo = itemGeo(hoverIdRef.current)
    if (pill && hoverGeo && hoverIdRef.current !== activeId) {
      pill.style.transition = 'none'
      pill.style.width = `${hoverGeo.width}px`
      pill.style.height = `${hoverGeo.height}px`
      pill.style.transform = `translate(${hoverGeo.left}px, ${hoverGeo.top}px)`
      pill.style.opacity = '1'
      pillShownRef.current = true
    }
    updateLine(false)
  }, [geometry, activeId, itemGeo, updateLine])

  const handleMouseOver = (event: React.MouseEvent) => {
    const target = (event.target as Element).closest?.('[data-navtree-item]')
    if (!target || !containerRef.current?.contains(target)) {
      setHover(null)
      return
    }
    setHover(target.getAttribute('data-navtree-item'))
  }

  const ctx: NavTreeContextValue = { register, reportActive }

  return (
    <NavTreeContext.Provider value={ctx}>
      <div
        ref={containerRef}
        className={cn('navtree-group relative', className)}
        onMouseOver={handleMouseOver}
        onMouseLeave={() => setHover(null)}
      >
        {children}
        {geometry ? (
          <>
            <div
              ref={pillRef}
              aria-hidden
              className={cn(
                'navtree-hoverpill pointer-events-none absolute left-0 top-0 z-0 rounded-[13px] opacity-0 will-change-transform',
                tone === 'dark' && 'navtree-hoverpill-on-dark',
                pillClassName,
              )}
            />
            <svg
              ref={svgRef}
              aria-hidden
              className={cn(
                'navtree-lines pointer-events-none absolute inset-0 h-full w-full overflow-visible',
                tone === 'dark' && 'navtree-lines-on-dark',
                svgClassName,
              )}
              fill="none"
            >
              <path
                ref={lineRef}
                d={`M ${geometry.trunkX} ${geometry.startY} L ${geometry.trunkX} ${geometry.maxY}`}
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                shapeRendering="geometricPrecision"
                style={{
                  opacity: 0,
                  transformBox: 'view-box',
                  transformOrigin: `${geometry.trunkX}px ${geometry.startY}px`,
                  transform: 'scaleY(0)',
                }}
              />
              {geometry.items.map((item) => (
                <path
                  key={item.id}
                  ref={(el) => {
                    if (el) pathsRef.current.set(item.id, el)
                    else pathsRef.current.delete(item.id)
                  }}
                  d={elbowPath(geometry, item)}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  shapeRendering="geometricPrecision"
                  style={{ opacity: 1 }}
                />
              ))}
            </svg>
          </>
        ) : null}
      </div>
    </NavTreeContext.Provider>
  )
}

/**
 * Zone dépliable des enfants d’un groupe de navigation : hauteur animée
 * par le Collapsible partagé (sans saut, instantanée en mouvement réduit).
 * Passer `open={false}` au `NavTreeGroup` parent pour masquer les
 * connecteurs dès le début du repli (sinon ils restent mesurés pendant
 * la fermeture). Pas d’animation au premier rendu.
 */
export function NavTreeCollapse({
  open,
  children,
}: {
  open: boolean
  children: ReactNode
}) {
  return (
    <Collapsible open={open}>
      <CollapsibleContent>{children}</CollapsibleContent>
    </Collapsible>
  )
}

/**
 * En-tête de groupe dépliable — style unique sidebar principale et nav
 * Réglages : AUCUN fond au repos (transparent, même quand un enfant est
 * actif), survol discret seulement. Ne jamais laisser la variante `ghost`
 * du Button décider : son `aria-expanded:bg-muted` peignait une pastille
 * blanche à texte sombre dès l’ouverture du groupe.
 * Libellé 14 px / 600, icône 18 px (trait 1,75) de la même couleur,
 * chevron 14 px atténué qui pivote de 180° à l’ouverture (150 ms).
 * Hauteur fixe 36 px ; enfants 34 px, écart 2 px.
 * `tone="dark"` : surface toujours sombre (sidebar principale, quel que
 * soit le thème) ; `tone="auto"` : suit le thème clair/sombre.
 */
export function NavTreeGroupHeader({
  open,
  onToggle,
  icon,
  label,
  tone = 'auto',
  active = false,
  className,
  chevronClassName,
  title,
  ariaLabel,
}: {
  open: boolean
  onToggle: () => void
  icon: ReactNode
  label: ReactNode
  tone?: 'auto' | 'dark'
  /** Le groupe contient la page courante : texte plus contrasté, jamais de fond. */
  active?: boolean
  className?: string
  chevronClassName?: string
  title?: string
  ariaLabel?: string
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      aria-expanded={open}
      aria-label={ariaLabel}
      title={title}
      onClick={onToggle}
      className={cn(
        'text-nav h-[30px] w-full justify-start gap-2 rounded-[13px] bg-transparent px-[8px] active:scale-100',
        // Le ghost du Button peint `dark:aria-expanded:bg-white/10` : à neutraliser
        // explicitement avec le même préfixe, sinon fond permanent en thème sombre.
        tone === 'dark'
          ? cn(
              'group/navhead text-[#dcdcdc] hover:bg-white/[0.06] hover:text-[#dcdcdc] aria-expanded:bg-transparent aria-expanded:text-[#dcdcdc] aria-expanded:hover:bg-white/[0.06] dark:aria-expanded:bg-transparent dark:hover:bg-white/[0.06] dark:aria-expanded:hover:bg-white/[0.06]',
              active &&
                'text-[#fcfcfc] hover:text-[#fcfcfc] aria-expanded:text-[#fcfcfc] aria-expanded:hover:text-[#fcfcfc] dark:hover:text-[#fcfcfc] dark:aria-expanded:text-[#fcfcfc]',
            )
          : 'group/navhead text-neutral-900 hover:bg-neutral-100 hover:text-neutral-900 aria-expanded:bg-transparent aria-expanded:text-neutral-900 aria-expanded:hover:bg-neutral-100 dark:text-neutral-100 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 dark:aria-expanded:bg-transparent dark:aria-expanded:text-neutral-100 dark:aria-expanded:hover:bg-neutral-800',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn('flex shrink-0 items-center [&_svg]:size-4! [&_svg]:text-[#dcdcdc] [&_svg]:[stroke-width:1.75]')}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate text-start">{label}</span>
      <ChevronDown
        aria-hidden
        className={cn(
          'ms-auto size-[14px] shrink-0 text-neutral-500 transition-[transform,color] duration-200 ease-out motion-reduce:transition-none',
          tone === 'dark'
            ? 'group-hover/navhead:text-neutral-300'
            : 'group-hover/navhead:text-neutral-700 dark:group-hover/navhead:text-neutral-300',
          open ? 'rotate-0' : '-rotate-90 group-hover/navhead:-rotate-45 rtl:rotate-90 rtl:group-hover/navhead:rotate-45',
          chevronClassName,
        )}
      />
    </Button>
  )
}

/**
 * Conteneur des enfants : padding-inline-start = var(--pill-x) partagée
 * avec le SVG (plus de `ps-[36px]` en dur).
 */
export const navTreeChildrenClass = 'navtree-children flex flex-col gap-[2px]'

/**
 * Enfant de groupe : 34 px, padding 0 10 px, 14 px / 400, tracking
 * -0,01 em. Couleurs exactes (repos/survol/actif) portées par les
 * classes `.navtree-child-*` de index.css (tokens de la maquette).
 */
export const navTreeChildClass =
  'text-nav-sub navtree-child-auto relative flex h-[30px] items-center gap-2 rounded-[13px] px-[8px] transition-[background-color,color,box-shadow] duration-150 ease-[var(--motion-ease-enter)] motion-reduce:transition-none'
export const navTreeChildActiveClass = 'navtree-active'

/** Enfant de groupe sur surface toujours sombre (sidebar principale). */
export const navTreeChildDarkClass =
  'text-nav-sub navtree-child-on-dark relative flex h-[30px] items-center gap-2 rounded-[13px] px-[8px] transition-[background-color,color,box-shadow] duration-150 ease-[var(--motion-ease-enter)] motion-reduce:transition-none'
export const navTreeChildDarkActiveClass = 'navtree-active'

/** Small sub-heading between child rows on the dark sidebar; not registered, so no tree branch. */
export function NavTreeHeading({ children }: { children: ReactNode }) {
  return (
    <p className="text-nav-section px-2.5 pb-0.5 pt-2 text-neutral-500">
      {children}
    </p>
  )
}

/** Non-link child row on the dark sidebar (e.g. « Plus »), registered so the tree draws its branch. */
export function NavTreeButton({
  id,
  expanded,
  onClick,
  children,
}: {
  id: string
  expanded: boolean
  onClick: () => void
  children: ReactNode
}) {
  const ctx = useContext(NavTreeContext)
  return (
    <Button
      ref={(el: HTMLButtonElement | null) => ctx?.register(id, el)}
      type="button"
      variant="ghost"
      aria-expanded={expanded}
      onClick={onClick}
      className={cn(
        navTreeChildDarkClass,
        'relative z-[1] w-full justify-start border-0 bg-transparent text-neutral-500 active:scale-100 hover:bg-white/[0.06] aria-expanded:bg-transparent aria-expanded:hover:bg-white/[0.06] dark:hover:bg-white/[0.06] dark:aria-expanded:bg-transparent',
        'hover:text-neutral-200 aria-expanded:text-neutral-500 aria-expanded:hover:text-neutral-200 dark:hover:text-neutral-200',
      )}
    >
      {children}
    </Button>
  )
}

export function NavTreeLink({
  to,
  end,
  className,
  activeClassName,
  forceActive,
  children,
}: {
  to: string
  end?: boolean
  className?: string
  activeClassName?: string
  forceActive?: boolean
  children: ReactNode
}) {
  const ctx = useContext(NavTreeContext)
  const location = useLocation()
  const isActive =
    forceActive === true || Boolean(matchPath({ path: to, end: Boolean(end) }, location.pathname))

  useEffect(() => {
    ctx?.reportActive(to, isActive)
    return () => ctx?.reportActive(to, false)
  }, [ctx, to, isActive])

  return (
    <NavLink
      to={to}
      end={end}
      data-navtree-item={to}
      ref={(el) => ctx?.register(to, el)}
      className={cn('relative z-[1]', className, isActive && activeClassName)}
      aria-current={isActive ? 'page' : undefined}
    >
      {children}
    </NavLink>
  )
}
