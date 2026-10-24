import { cn } from '@/lib/utils'

/** Contour du symbole After Lead (viewBox mark-only 0 0 200 123.07). */
const MARK_PATH =
  'M0,122.99C39.57,83.43,80.57,43.15,120.21,3.54c2.27-2.27,5.34-3.54,8.55-3.54h52.69v78.63c0,1.86,1.51,3.37,3.37,3.37h32.31s0,40.99,0,40.99h-36.44c-.23-11.8.17-24.88.05-36.9-.02-1.85-1.52-3.34-3.38-3.34-4.35,0-8.17,0-12.7,0-.92,0-1.81.36-2.46,1.01-12.31,12.31-25.91,25.93-38.22,38.24-.64.64-1.5.99-2.4.98-40.29-.23-81.32.25-121.59,0Z'

/**
 * Illustration hero : marque After Lead en objet 3D soft (SVG inline + gradients).
 * Pas d’asset tiers — uniquement notre path de logo.
 */
export function AskAiMark3d({ className }: { className?: string }) {
  const uid = 'askAiMark'
  return (
    <div
      className={cn('ask-ai-mark-float relative flex h-[140px] w-[140px] items-center justify-center', className)}
      aria-hidden
    >
      <div className="ask-ai-mark-glow pointer-events-none absolute inset-x-4 bottom-1 h-6 rounded-[50%] bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--brand-orange)_45%,transparent),transparent_70%)] blur-[6px] dark:bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--brand-orange)_55%,transparent),transparent_72%)]" />
      <svg
        viewBox="-12 -8 224 148"
        className="relative h-[112px] w-[140px] drop-shadow-[0_10px_18px_color-mix(in_srgb,var(--brand-orange)_28%,transparent)] dark:drop-shadow-[0_12px_22px_color-mix(in_srgb,var(--brand-orange)_38%,transparent)]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id={`${uid}-body`} x1="12%" y1="8%" x2="88%" y2="92%">
            <stop offset="0%" stopColor="#ffb08a" />
            <stop offset="32%" stopColor="#ff7a52" />
            <stop offset="62%" stopColor="#fc5a31" />
            <stop offset="100%" stopColor="#c43a18" />
          </linearGradient>
          <radialGradient id={`${uid}-shine`} cx="32%" cy="22%" r="55%">
            <stop offset="0%" stopColor="#fff5ee" stopOpacity="0.75" />
            <stop offset="45%" stopColor="#ffc9b0" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#fc5a31" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}-side`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e04a24" />
            <stop offset="100%" stopColor="#8f2a12" />
          </linearGradient>
          <filter id={`${uid}-soft`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur in="SourceAlpha" stdDeviation="1.2" result="b" />
            <feOffset dy="1" result="o" />
            <feComponentTransfer in="o" result="s">
              <feFuncA type="linear" slope="0.35" />
            </feComponentTransfer>
            <feMerge>
              <feMergeNode in="s" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Extrusion / ombre portée latérale */}
        <g opacity="0.55" transform="translate(3.5 4.5)">
          <path d={MARK_PATH} fill={`url(#${uid}-side)`} />
        </g>
        <g opacity="0.35" transform="translate(2 2.5)">
          <path d={MARK_PATH} fill="#a83214" />
        </g>

        {/* Corps principal */}
        <g filter={`url(#${uid}-soft)`}>
          <path d={MARK_PATH} fill={`url(#${uid}-body)`} />
          <path d={MARK_PATH} fill={`url(#${uid}-shine)`} />
        </g>

        {/* Highlight intérieur doux */}
        <path
          d={MARK_PATH}
          fill="none"
          stroke="#ffe8dc"
          strokeOpacity="0.35"
          strokeWidth="1.25"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  )
}

/** Sparkle maison (top bar) — même famille visuelle, pas Lucide. */
export function AskAiSparkleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 2.2l1.05 3.7 3.7 1.05-3.7 1.05L12 11.7l-1.05-3.7L7.25 6.95l3.7-1.05L12 2.2zm6.4 7.3.7 2.45 2.45.7-2.45.7-.7 2.45-.7-2.45-2.45-.7 2.45-.7.7-2.45zM5.6 13.1l.75 2.6 2.6.75-2.6.75-.75 2.6-.75-2.6-2.6-.75 2.6-.75.75-2.6z" />
    </svg>
  )
}
