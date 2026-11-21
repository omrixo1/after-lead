import { useState } from 'react'
import { CircleHelp } from 'lucide-react'

import { cn } from '../cn'
import { Tooltip, TooltipContent, TooltipTrigger } from '../primitives/tooltip'

import { useUiStrings } from './ui-strings'

/**
 * « (?) » next to a title or label: the explanation moves out of the page into a tooltip
 * (hover, keyboard focus or tap).
 */
function HelpTooltip({
  text,
  label,
  side = 'top',
  className,
}: {
  text: string
  /** Accessible name of the trigger; defaults to the translated « Help ». */
  label?: string
  side?: 'top' | 'right' | 'bottom' | 'left'
  className?: string
}) {
  const strings = useUiStrings()
  const [open, setOpen] = useState(false)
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
            'inline-flex size-5 shrink-0 items-center justify-center rounded-full align-middle text-neutral-400 transition-colors hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 dark:text-neutral-500 dark:hover:text-neutral-200',
            className,
          )}
        >
          <CircleHelp className="size-3.5" strokeWidth={2} />
        </button>
      </TooltipTrigger>
      <TooltipContent side={side} sideOffset={4} className="max-w-[240px] text-[12px] leading-[18px]">
        {text}
      </TooltipContent>
    </Tooltip>
  )
}

export { HelpTooltip }
