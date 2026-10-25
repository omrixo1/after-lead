import { useId } from 'react'

import { cn } from '@/lib/utils'

/** Contour du symbole After Lead (viewBox mark-only 0 0 200 123.07). */
const MARK_PATH =
  'M0,122.99C39.57,83.43,80.57,43.15,120.21,3.54c2.27-2.27,5.34-3.54,8.55-3.54h52.69v78.63c0,1.86,1.51,3.37,3.37,3.37h32.31s0,40.99,0,40.99h-36.44c-.23-11.8.17-24.88.05-36.9-.02-1.85-1.52-3.34-3.38-3.34-4.35,0-8.17,0-12.7,0-.92,0-1.81.36-2.46,1.01-12.31,12.31-25.91,25.93-38.22,38.24-.64.64-1.5.99-2.4.98-40.29-.23-81.32.25-121.59,0Z'

const SIZE_PX = {
  sm: 28,
  md: 112,
  lg: 120,
} as const

export type AskAiMark3dSize = keyof typeof SIZE_PX

/**
 * Soft-3D After Lead mark.
 * - `sm` : icône sidebar nette (viewBox serré, pas de glow/float)
 * - `md` / `lg` : hero soft-3D
 */
export function AskAiMark3d({
  className,
  size = 'lg',
}: {
  className?: string
  size?: AskAiMark3dSize
}) {
  const uid = useId().replace(/:/g, '')
  const px = SIZE_PX[size]

  if (size === 'sm') {
    // Ratio natif du mark (~200×123) — pas de carré qui crop / déforme.
    const w = 32
    const h = Math.round((w * 123) / 200)
    return (
      <div
        className={cn('relative shrink-0', className)}
        style={{ width: w, height: h }}
        aria-hidden
      >
        <svg
          viewBox="0 0 200 123"
          className="block size-full"
          xmlns="http://www.w3.org/2000/svg"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <linearGradient id={`${uid}-sm`} x1="8%" y1="0%" x2="92%" y2="100%">
              <stop offset="0%" stopColor="#ffb08a" />
              <stop offset="45%" stopColor="#fc5a31" />
              <stop offset="100%" stopColor="#b83314" />
            </linearGradient>
          </defs>
          <path d={MARK_PATH} fill={`url(#${uid}-sm)`} />
        </svg>
      </div>
    )
  }

  return (
    <div
      className={cn(
        'ask-ai-mark-float relative flex shrink-0 items-center justify-center overflow-visible',
        className,
      )}
      style={{ width: px, height: px }}
      aria-hidden
    >
      <div
        className="pointer-events-none absolute bottom-[6px] left-1/2 h-[14px] w-[72%] -translate-x-1/2 rounded-[50%] bg-black/20 blur-[10px] dark:bg-black/50"
        style={{ transform: 'translateX(-50%) scaleY(0.55)' }}
      />

      <svg
        viewBox="0 0 220 150"
        className="relative size-full overflow-visible"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <linearGradient id={`${uid}-body`} x1="8%" y1="0%" x2="92%" y2="100%">
            <stop offset="0%" stopColor="#ffd0b8" />
            <stop offset="22%" stopColor="#ff9a6e" />
            <stop offset="48%" stopColor="#fc5a31" />
            <stop offset="78%" stopColor="#d4451f" />
            <stop offset="100%" stopColor="#9a2e12" />
          </linearGradient>
          <radialGradient id={`${uid}-spec`} cx="28%" cy="18%" r="48%">
            <stop offset="0%" stopColor="#fff8f3" stopOpacity="0.92" />
            <stop offset="35%" stopColor="#ffc9a8" stopOpacity="0.45" />
            <stop offset="70%" stopColor="#fc5a31" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#fc5a31" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}-rim`} x1="0%" y1="0%" x2="100%" y2="80%">
            <stop offset="0%" stopColor="#ffe6d6" stopOpacity="0.55" />
            <stop offset="55%" stopColor="#fc5a31" stopOpacity="0" />
            <stop offset="100%" stopColor="#5c1808" stopOpacity="0.25" />
          </linearGradient>
          <linearGradient id={`${uid}-extrude`} x1="20%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#c43a18" />
            <stop offset="100%" stopColor="#6b1f0c" />
          </linearGradient>
          <filter id={`${uid}-soft`} x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur in="SourceAlpha" stdDeviation="1.4" result="b" />
            <feOffset dy="1.2" dx="0.4" result="o" />
            <feComponentTransfer in="o" result="s">
              <feFuncA type="linear" slope="0.4" />
            </feComponentTransfer>
            <feMerge>
              <feMergeNode in="s" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id={`${uid}-drop`} x="-40%" y="-40%" width="180%" height="200%">
            <feDropShadow
              dx="0"
              dy="8"
              stdDeviation="7"
              floodColor="#fc5a31"
              floodOpacity="0.32"
            />
            <feDropShadow
              dx="0"
              dy="2"
              stdDeviation="2"
              floodColor="#000000"
              floodOpacity="0.22"
            />
          </filter>
        </defs>

        <g transform="translate(10 10)" filter={`url(#${uid}-drop)`}>
          <g opacity="0.55" transform="translate(4.5 5.5)">
            <path d={MARK_PATH} fill={`url(#${uid}-extrude)`} />
          </g>
          <g opacity="0.4" transform="translate(2.5 3)">
            <path d={MARK_PATH} fill="#a83214" />
          </g>
          <g filter={`url(#${uid}-soft)`}>
            <path d={MARK_PATH} fill={`url(#${uid}-body)`} />
            <path d={MARK_PATH} fill={`url(#${uid}-spec)`} />
            <path d={MARK_PATH} fill={`url(#${uid}-rim)`} />
          </g>
          <path
            d={MARK_PATH}
            fill="none"
            stroke="#fff0e6"
            strokeOpacity="0.42"
            strokeWidth="1.4"
            vectorEffect="non-scaling-stroke"
          />
        </g>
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
