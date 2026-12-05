import * as React from 'react'

import { cn } from '../cn'

/** Shopify admin text field — h-32px, radius 8, field shadow, orange focus. */
export const fieldChromeClassName = cn(
  'h-8 w-full min-w-0 rounded-lg border-0 bg-field px-3 text-input text-ink shadow-field outline-none transition-[box-shadow,background-color] duration-[150ms]',
  'placeholder:text-ink-disabled',
  'focus-visible:shadow-[0_0_0_2px_var(--border-focus)]',
  'disabled:cursor-not-allowed disabled:opacity-60',
  'aria-invalid:shadow-[0_0_0_2px_var(--tone-critical-bg)]',
)

function Input({ className, type = 'text', ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        fieldChromeClassName,
        'file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-ink',
        type === 'password' &&
          'font-sans tracking-normal [-webkit-text-security:disc] [text-security:disc]',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
