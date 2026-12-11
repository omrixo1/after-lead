import type { CSSProperties, ReactNode, Ref } from 'react'

import { cn } from '@/lib/utils'
import { PAGE_SCROLL_PAD, SCROLL_SAFE_PAD } from '@/lib/page-layout'

export type PageScrollProps = {
  children: ReactNode
  className?: string
  style?: CSSProperties
  /**
   * `page` — 24 px sides / 8 top / 32 bottom (default page body).
   * `safe` — 8 px all sides (drawers, side panels, nested card strips).
   */
  pad?: 'page' | 'safe' | 'none'
  /** Extra attrs (e.g. data-sticky-scroll) — prefer StickyTableShell for list pages. */
  'data-page-scroll'?: string
  ref?: Ref<HTMLDivElement>
}

/**
 * Shared page / panel scroller. Padding lives INSIDE the overflow container so
 * card soft shadows / rings are never clipped at the edges.
 */
export function PageScroll({
  children,
  className,
  style,
  pad = 'page',
  ref,
  ...rest
}: PageScrollProps & Record<string, unknown>) {
  return (
    <div
      ref={ref}
      data-page-scroll={pad === 'none' ? undefined : ''}
      style={style}
      className={cn(
        // Only the page scroller scrolls; ancestors must be h-full/min-h-0 flex columns.
        'min-h-0 flex-1 overflow-y-auto overflow-x-hidden',
        pad === 'page' && PAGE_SCROLL_PAD,
        pad === 'safe' && SCROLL_SAFE_PAD,
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  )
}
