import * as React from 'react'

import { cn } from '@/lib/utils'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'text-input flex min-h-[80px] w-full rounded-[10px] border border-neutral-300 bg-white px-[12px] py-2 text-neutral-900 shadow-none outline-none transition-colors',
        'placeholder:text-neutral-400',
        'focus-visible:border-neutral-500 focus-visible:ring-2 focus-visible:ring-neutral-900/15',
        'disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:opacity-70',
        'dark:border-neutral-500 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500',
        'dark:focus-visible:border-neutral-400 dark:focus-visible:ring-white/20',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
