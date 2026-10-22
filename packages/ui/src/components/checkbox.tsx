import * as React from 'react'
import { Checkbox as CheckboxPrimitive } from 'radix-ui'

import { cn } from '../cn'

/**
 * Case à cocher universelle : coche dessinée (trait SVG animé 150 ms),
 * états hover/focus/disabled cohérents avec le Switch.
 */
function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'peer inline-flex size-[18px] shrink-0 cursor-pointer items-center justify-center rounded-[5px] border border-neutral-300 bg-white transition-colors duration-[120ms]',
        'hover:border-neutral-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1',
        'data-[state=checked]:border-primary data-[state=checked]:bg-primary',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'dark:border-neutral-600 dark:bg-neutral-900 dark:data-[state=checked]:border-primary',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center">
        <svg
          viewBox="0 0 16 16"
          className="size-3 text-white"
          fill="none"
          aria-hidden
        >
          <path
            d="M3.5 8.5 L6.5 11.5 L12.5 4.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="14"
            className="motion-checkbox-check"
          />
        </svg>
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
