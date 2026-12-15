import { ChevronDown } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

import { cn } from '../cn'

/**
 * In-cell popover / menu trigger (Shopify admin tables).
 * Negative margin keeps text aligned with the column while growing the hit area.
 * Chevron appears on row hover (`group` on `<tr>`) and when the control is open/focused.
 */
export function CellTrigger({
  className,
  showChevron = false,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  showChevron?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      data-cell-trigger=""
      data-slot="cell-trigger"
      className={cn(
        'group/cell-trigger inline-flex min-h-7 max-w-full items-center gap-1 rounded-lg px-2 py-1',
        '-mx-2 -my-1',
        'text-start transition-colors duration-[120ms] ease-out',
        'hover:bg-fill-hover active:bg-fill-active',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
        'disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <span className="min-w-0 flex-1">{children}</span>
      {showChevron ? (
        <ChevronDown
          aria-hidden
          className={cn(
            // !opacity beats global svg.lucide { opacity: 0.8 } in merchant-app.
            'size-3.5 shrink-0 text-content-secondary !opacity-0 transition-opacity duration-[120ms]',
            // Row hover (DataTableRow uses `group`), open/focus of this control.
            'group-hover:!opacity-70 group-focus-within:!opacity-70',
            'group-hover/cell-trigger:!opacity-70 group-focus-within/cell-trigger:!opacity-70',
            'group-data-[state=open]/cell-trigger:!opacity-70',
          )}
        />
      ) : null}
    </button>
  )
}
