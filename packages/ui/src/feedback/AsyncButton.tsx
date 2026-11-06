import { Check, Loader2 } from 'lucide-react'
import * as React from 'react'

import { cn } from '../cn'
import { Button, type ButtonProps } from '../components/button'

type Phase = 'idle' | 'loading' | 'success' | 'error'

/**
 * Button with loading → success check (1s) or error shake.
 * Width stays fixed; disabled while pending to prevent double submits.
 */
export function AsyncButton({
  onAction,
  successHoldMs = 1000,
  children,
  className,
  disabled,
  ...props
}: Omit<ButtonProps, 'loading' | 'onClick'> & {
  onAction: () => void | Promise<void>
  successHoldMs?: number
}) {
  const [phase, setPhase] = React.useState<Phase>('idle')
  const widthRef = React.useRef<HTMLSpanElement>(null)
  const [width, setWidth] = React.useState<number | null>(null)

  React.useLayoutEffect(() => {
    if (phase !== 'idle' && widthRef.current && width == null) {
      setWidth(widthRef.current.offsetWidth)
    }
    if (phase === 'idle') setWidth(null)
  }, [phase, width])

  const run = async () => {
    if (phase === 'loading') return
    setPhase('loading')
    try {
      await onAction()
      setPhase('success')
      window.setTimeout(() => setPhase('idle'), successHoldMs)
    } catch {
      setPhase('error')
      window.setTimeout(() => setPhase('idle'), 700)
    }
  }

  return (
    <Button
      {...props}
      disabled={disabled || phase === 'loading' || phase === 'success'}
      className={cn(phase === 'error' && 'al-shake', className)}
      style={width != null ? { width, minWidth: width } : undefined}
      onClick={() => void run()}
    >
      <span ref={widthRef} className="inline-flex items-center gap-1.5">
        {phase === 'loading' ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
        {phase === 'success' ? <Check className="size-3.5" aria-hidden /> : null}
        {phase === 'idle' || phase === 'error' ? children : children}
      </span>
    </Button>
  )
}
