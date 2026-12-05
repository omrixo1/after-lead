import * as React from 'react'

import { fieldChromeClassName } from '@afterlead/ui'

import { cn } from '@/lib/utils'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        fieldChromeClassName,
        'min-h-[80px] h-auto py-2',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
