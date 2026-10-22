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
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown } from 'lucide-react'
import { NavLink, matchPath, useLocation } from 'react-router-dom'

import { Button, MOTION_INSTANT, MOTION_TRANSITION, useMotionEnabled } from '@afterlead/ui'
import { cn } from '@/lib/utils'

/**
 * Sous-navigation en arborescence (barre latérale principale et Réglages).
 *
 * Règles visuelles (maquette) :
 * - une ligne verticale fine démarre juste sous l’icône du parent,
 *   alignée sur son centre horizontal ;
 * - seul l’enfant ACTIF reçoit un connecteur : la ligne tourne en coude
 *   cubique façon arc de cercle (rayon 10) et touche presque la pastille de l’enfant
 *   (arrêt 4 px avant, pas de chevron — illisible à 1 px) ;
 * - au survol d’un autre enfant, son connecteur (opacité 0,6, fondu
 *   120 ms) et la pastille de survol apparaissent en plus ; la ligne
 *   descend alors jusqu’au plus bas des deux, puis s’efface à la sortie ;
 * - aucun connecteur ni ligne quand rien n’est actif ni survolé, et la
 *   ligne ne dépasse jamais l’enfant connecté le plus bas ;
 * - UNICITÉ DU TRAIT : la verticale est dessinée une seule fois, dans
 *   une seule couleur, et chaque connecteur ne dessine QUE son arc et
 *   son segment horizontal (jamais la verticale par-dessus). Aucun
 *   segment n’est donc sur-dessiné : pas de ligne bicolore « divisée »
 *   ni de joint épais au départ de la courbe.
 *
 * Performance du survol (60 fps, zéro jank) :
 * - la géométrie (positions des enfants, ligne, pointes) est mesurée
 *   une seule fois par changement structurel (montage, redimension,
 *   ouverture/fermeture du groupe, changement de page) puis cachée ;
 *   le survol ne mesure RIEN et ne déclenche AUCUN re-render React ;
 * - un connecteur SVG par enfant est pré-rendu dans un overlay unique ;
 *   le survol ne fait que basculer `opacity` en transition CSS
 *   (120 ms), sans jamais remonter de nœud ; trait 1 px net (coordonnées
 *   au demi-pixel, geometricPrecision) ;
 * - la pastille de survol est UN élément unique qui glisse d’enfant en
 *   enfant en `transform: translate` (160 ms, courbe standard) et
 *   s’efface en 100 ms à la sortie ; l’extrémité basse de la ligne
 *   verticale est reposée directement sur son `d` (aucune transform :
 *   le trait n’est jamais étiré ni flouté). Aucune transition sur
 *   width/height/top ; `will-change` limité à la pastille ;
 * - mouvement réduit : bascules instantanées.
 */

type ItemGeometry = {
  id: string
  /** Centre vertical de l’enfant (connecteur). */
  y: number
  /** Pointe du chevron (6 px avant la pastille). */
  tipX: number
  top: number
  left: number
  width: number
  height: number
}

type Geometry = {
  lineX: number
  startY: number
  /** Bas de l’enfant le plus bas (longueur maximale de la ligne). */
  maxY: number
  rtl: boolean
  items: ItemGeometry[]
}

type NavTreeContextValue = {
  register: (id: string, el: HTMLElement | null) => void
  reportActive: (id: string, active: boolean) => void
}

const NavTreeContext = createContext<NavTreeContextValue | null>(null)

const ELBOW_RADIUS = 10
/** Le coude se termine 4 px avant la pastille (pas de chevron : illisible à 1x). */
const TIP_GAP = 4
const CONNECTOR_MS = 120
const PILL_MS = 160
const FADE_MS = 100
/** Opacité du connecteur de survol (l’actif reste à 1). */
const HOVER_CONNECTOR_OPACITY = '0.6'
/** Constante de Bézier approchant un quart de cercle (courbure régulière). */
const ARC_KAPPA = 0.5523

/** Arrondi au demi-pixel le plus proche (trait net 1x / Retina). */
const snapHalf = (v: number) => Math.round(v * 2) / 2
/**
 * Arrondi au centre de pixel (partie fractionnaire ,5) : un trait de 1 px centré sur
 * la coordonnée tombe alors sur un seul pixel — net, sans bavure.
 */
const snapCenter = (v: number) => Math.round(v - 0.5) + 0.5

/** Rayon effectif du coude d’un enfant (borné par la place disponible). */
function elbowRadius(geo: Geometry, item: ItemGeometry): number {
  return Math.min(
    ELBOW_RADIUS,
    Math.abs(item.tipX - geo.lineX),
    Math.max(0, item.y - geo.startY),
  )
}

/**
 * UN path par connecteur, limité à l’arc et au segment horizontal :
 * coude en Bézier cubique approchant un arc de cercle (rayon 10,
 * tangentes verticale puis horizontale, courbure régulière — pas
 * l’angle sec d’une quadratique) → horizontale jusqu’à 4 px de la
 * pastille. La verticale n’est JAMAIS redessinée ici : l’arc démarre
 * exactement sur la ligne (tangente verticale commune), le raccord
 * est invisible et la ligne garde une couleur uniforme.
 */
function elbowPath(geo: Geometry, item: ItemGeometry): string {
  const s = geo.rtl ? -1 : 1
  const x = geo.lineX
  const r = elbowRadius(geo, item)
  const k = r * ARC_KAPPA
  return (
    `M ${x} ${item.y - r} ` +
    `C ${x} ${item.y - r + k} ${x + s * (r - k)} ${item.y} ${x + s * r} ${item.y} ` +
    `L ${item.tipX} ${item.y}`
  )
}

export function NavTreeGroup({
  anchorRef,
  className,
  svgClassName,
  pillClassName,
  tone = 'auto',
  children,
}: {
  /** Élément parent (sa première icône sert d’ancre à la ligne). */
  anchorRef: RefObject<HTMLElement | null>
  className?: string
  /** Couleur de la ligne (currentColor du SVG). */
  svgClassName?: string
  /** Fond de la pastille de survol glissante (défaut : clair/sombre auto). */
  pillClassName?: string
  /** `dark` : surface toujours sombre (sidebar principale) ; `auto` : suit le thème. */
  tone?: 'auto' | 'dark'
  children: ReactNode
}) {
  // Une seule couleur de trait pour la ligne ET tous les connecteurs :
  // jamais deux teintes superposées sur la verticale.
  const stroke =
    tone === 'dark' ? 'stroke-zinc-600' : 'stroke-zinc-400 dark:stroke-zinc-600'
  const containerRef = useRef<HTMLDivElement | null>(null)
  const itemsRef = useRef(new Map<string, HTMLElement>())
  const pathsRef = useRef(new Map<string, SVGPathElement>())
  const lineRef = useRef<SVGPathElement | null>(null)
  const pillRef = useRef<HTMLDivElement | null>(null)
  const hoverIdRef = useRef<string | null>(null)
  const pillShownRef = useRef(false)
  const dashResetTimer = useRef<number | null>(null)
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
        prev.lineX === next.lineX &&
        prev.startY === next.startY &&
        prev.maxY === next.maxY &&
        prev.rtl === next.rtl &&
        prev.items.length === next.items.length &&
        prev.items.every((it, i) => {
          const n = next.items[i]
          return (
            n !== undefined &&
            it.id === n.id &&
            it.y === n.y &&
            it.tipX === n.tipX &&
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
    const lineX = snapCenter(iRect.left + iRect.width / 2 - cRect.left)
    const startY = snapHalf(iRect.bottom - cRect.top + 4)
    const s = rtl ? -1 : 1

    const items: ItemGeometry[] = []
    for (const [id, el] of itemsRef.current) {
      const r = el.getBoundingClientRect()
      if (r.height === 0) continue
      const edge = rtl ? r.right - cRect.left : r.left - cRect.left
      items.push({
        id,
        y: snapCenter(r.top + r.height / 2 - cRect.top),
        tipX: snapHalf(edge - s * TIP_GAP),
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
    publishGeometry({
      lineX,
      startY,
      maxY: Math.max(...items.map((it) => it.y)),
      rtl,
      items,
    })
  }, [anchorRef, publishGeometry])

  // Mesures structurelles uniquement : montage, changement de page
  // active (le contenu peut bouger), redimensionnements (dont
  // l’ouverture/fermeture animée du groupe) et chargement des polices.
  // Le survol ne passe jamais par ici.
  useLayoutEffect(measure, [measure, activeId])
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const observer = new ResizeObserver(() => measure())
    observer.observe(container)
    if (anchorRef.current) observer.observe(anchorRef.current)
    window.addEventListener('resize', measure)
    let cancelled = false
    document.fonts?.ready
      .then(() => {
        if (!cancelled) measure()
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [measure, anchorRef])

  /* ------- Survol : manipulations DOM directes, aucun setState ------- */

  const itemGeo = useCallback((id: string | null) => {
    if (!id) return undefined
    return geometryRef.current?.items.find((it) => it.id === id)
  }, [])

  const updateLine = useCallback(() => {
    const line = lineRef.current
    const geo = geometryRef.current
    if (!line || !geo) return
    // La ligne s’arrête exactement où commence le coude de l’enfant
    // connecté le plus bas : la courbe prend le relais en tangente,
    // sans crochet ni bout de ligne qui dépasse dans le coin.
    // L’extrémité est posée directement sur le `d` (aucune transform
    // scaleY : pas de trait étiré ni de cap déformé, rendu net).
    const connected = [itemGeo(activeIdRef.current), itemGeo(hoverIdRef.current)]
      .filter((it) => it !== undefined)
      .sort((a, b) => b.y - a.y)
    const lowest = connected[0]
    if (!lowest) {
      line.style.opacity = '0'
      return
    }
    // Jonction nette : la ligne (extrémité plate) s’arrête exactement
    // au départ de l’arc ; le cap arrondi de l’arc, tangent vertical,
    // prend le relais sans cran ni bout pendant.
    const endY = lowest.y - elbowRadius(geo, lowest)
    if (endY <= geo.startY) {
      line.style.opacity = '0'
      return
    }
    line.setAttribute('d', `M ${geo.lineX} ${geo.startY} L ${geo.lineX} ${endY}`)
    line.style.opacity = '1'
  }, [itemGeo])

  const showPath = useCallback(
    (id: string) => {
      const path = pathsRef.current.get(id)
      if (!path) return
      if (dashResetTimer.current) {
        window.clearTimeout(dashResetTimer.current)
        dashResetTimer.current = null
      }
      // Même path pré-rendu : simple fondu d’opacité (120 ms) vers 0,6.
      path.style.transition = motionEnabled
        ? `opacity ${CONNECTOR_MS}ms ease-out`
        : 'none'
      path.style.opacity = HOVER_CONNECTOR_OPACITY
    },
    [motionEnabled],
  )

  const fadePath = useCallback(
    (id: string) => {
      const path = pathsRef.current.get(id)
      if (!path) return
      path.style.transition = `opacity ${FADE_MS}ms ease`
      path.style.opacity = '0'
      if (dashResetTimer.current) window.clearTimeout(dashResetTimer.current)
      dashResetTimer.current = window.setTimeout(() => {
        dashResetTimer.current = null
        path.style.transition = 'none'
      }, FADE_MS + 40)
    },
    [],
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
          // Première apparition : placement immédiat (opacité 0), puis fondu.
          pill.style.transition = 'none'
          pill.style.transform = transform
          pill.style.opacity = '1'
          void pill.offsetWidth
          pill.style.transition = motionEnabled
            ? `transform ${PILL_MS}ms cubic-bezier(0.2, 0, 0, 1), opacity ${FADE_MS}ms ease`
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

  // Après chaque mesure structurelle : resynchroniser l’actif (rendu par
  // React) et le survol éventuel sur la nouvelle géométrie, sans animer.
  useLayoutEffect(() => {
    const geo = geometryRef.current
    if (!geo) return
    for (const item of geo.items) {
      const path = pathsRef.current.get(item.id)
      if (!path) continue
      const isActive = item.id === activeId
      const isHovered = item.id === hoverIdRef.current
      path.style.transition = 'none'
      path.style.opacity = isActive ? '1' : isHovered ? HOVER_CONNECTOR_OPACITY : '0'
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
    updateLine()
  }, [geometry, activeId, itemGeo, updateLine])

  useEffect(
    () => () => {
      if (dashResetTimer.current) window.clearTimeout(dashResetTimer.current)
    },
    [],
  )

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
        className={cn('relative', className)}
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
                'navtree-hoverpill pointer-events-none absolute left-0 top-0 z-0 rounded-[8px] opacity-0 will-change-transform',
                tone === 'dark' && 'navtree-hoverpill-on-dark',
                pillClassName,
              )}
            />
            <svg
              aria-hidden
              className={cn(
                'pointer-events-none absolute inset-0 h-full w-full overflow-visible',
                svgClassName,
              )}
              fill="none"
            >
              <path
                ref={lineRef}
                d={`M ${geometry.lineX} ${geometry.startY} L ${geometry.lineX} ${geometry.maxY}`}
                className={stroke}
                strokeWidth={1}
                strokeLinecap="butt"
                shapeRendering="geometricPrecision"
                style={{
                  opacity: 0,
                  transition: motionEnabled ? `opacity ${FADE_MS}ms ease` : 'none',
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
                  className={stroke}
                  strokeWidth={1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  shapeRendering="geometricPrecision"
                  style={{ opacity: 0 }}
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
        'h-[36px] w-full justify-start gap-2 rounded-[8px] bg-transparent px-[8px] text-[14px] font-semibold leading-[20px] tracking-[-0.01em] active:scale-100',
        tone === 'dark'
          ? 'text-neutral-100 hover:bg-neutral-800 hover:text-neutral-100 aria-expanded:bg-transparent aria-expanded:text-neutral-100 aria-expanded:hover:bg-neutral-800 dark:hover:bg-neutral-800 dark:aria-expanded:hover:bg-neutral-800'
          : 'text-neutral-900 hover:bg-neutral-100 hover:text-neutral-900 aria-expanded:bg-transparent aria-expanded:text-neutral-900 aria-expanded:hover:bg-neutral-100 dark:text-neutral-100 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 dark:aria-expanded:bg-transparent dark:aria-expanded:text-neutral-100 dark:aria-expanded:hover:bg-neutral-800',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn('flex shrink-0 items-center [&_svg]:size-[18px]! [&_svg]:[stroke-width:1.75]')}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate text-start">{label}</span>
      <ChevronDown
        aria-hidden
        className={cn(
          'ms-auto size-[14px] shrink-0 text-neutral-500 transition-transform duration-150 motion-reduce:transition-none',
          open ? 'rotate-180' : 'rotate-0',
          chevronClassName,
        )}
      />
    </Button>
  )
}

/**
 * Enfant de groupe : 34 px, padding 0 10 px, 14 px / 400, tracking
 * -0,01 em. Couleurs exactes (repos/survol/actif) portées par les
 * classes `.navtree-child-*` de index.css (tokens de la maquette).
 */
export const navTreeChildClass =
  'navtree-child-auto flex h-[34px] items-center gap-2 rounded-[8px] px-[10px] text-[14px] font-normal leading-[20px] tracking-[-0.01em] transition-colors duration-100'
export const navTreeChildActiveClass = 'navtree-active'

/** Enfant de groupe sur surface toujours sombre (sidebar principale). */
export const navTreeChildDarkClass =
  'navtree-child-on-dark flex h-[34px] items-center gap-2 rounded-[8px] px-[10px] text-[14px] font-normal leading-[20px] tracking-[-0.01em] transition-colors duration-100'
export const navTreeChildDarkActiveClass = 'navtree-active'

export function NavTreeLink({
  to,
  end,
  className,
  activeClassName,
  children,
}: {
  to: string
  end?: boolean
  className?: string
  activeClassName?: string
  children: ReactNode
}) {
  const ctx = useContext(NavTreeContext)
  const location = useLocation()
  const isActive = Boolean(matchPath({ path: to, end: Boolean(end) }, location.pathname))

  useEffect(() => {
    ctx?.reportActive(to, isActive)
  }, [ctx, to, isActive])

  return (
    <NavLink
      to={to}
      end={end}
      data-navtree-item={to}
      ref={(el) => ctx?.register(to, el)}
      className={cn('relative z-[1]', className, isActive && activeClassName)}
    >
      {children}
    </NavLink>
  )
}
