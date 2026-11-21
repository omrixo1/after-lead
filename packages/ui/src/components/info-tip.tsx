import { useState } from 'react'
import { Info } from 'lucide-react'

import { cn } from '../cn'
import { Tooltip, TooltipContent, TooltipTrigger } from '../primitives/tooltip'

import { useUiStrings } from './ui-strings'

/**
 * ⓘ next to a label: explanation on hover (desktop) / tap (mobile).
 * Keyboard-focusable; tooltip capped at 240px.
 */
function InfoTip({
  text,
  label,
  side = 'top',
  className,
}: {
  text: string
  /** Accessible name; defaults to translated « Help ». */
  label?: string
  side?: 'top' | 'right' | 'bottom' | 'left'
  className?: string
}) {
  const strings = useUiStrings()
  const [open, setOpen] = useState(false)
  if (!text.trim()) return null
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label ?? strings.help}
          onPointerDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.preventDefault()
            setOpen((value) => !value)
          }}
          className={cn(
            'inline-flex size-[18px] shrink-0 items-center justify-center rounded-full align-middle text-neutral-400 transition-colors',
            'hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
            'dark:text-neutral-500 dark:hover:text-neutral-200',
            className,
          )}
        >
          <Info className="size-3.5" strokeWidth={2} aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent
        side={side}
        sideOffset={4}
        className="max-w-[240px] text-[12px] leading-[18px]"
      >
        {text}
      </TooltipContent>
    </Tooltip>
  )
}

export { InfoTip }
