import * as React from 'react'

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
  ...props
}: Omit<ButtonProps, 'loading' | 'feedback' | 'onClick'> & {
  onAction: () => void | Promise<void>
  successHoldMs?: number
}) {
  const [phase, setPhase] = React.useState<Phase>('idle')
  const timer = React.useRef<number | undefined>(undefined)

  React.useEffect(() => () => window.clearTimeout(timer.current), [])

  const run = async () => {
    if (phase === 'loading') return
    window.clearTimeout(timer.current)
    setPhase('loading')
    try {
      await onAction()
      setPhase('success')
      timer.current = window.setTimeout(() => setPhase('idle'), successHoldMs)
    } catch {
      setPhase('error')
      timer.current = window.setTimeout(() => setPhase('idle'), 700)
    }
  }

  return (
    <Button
      {...props}
      loading={phase === 'loading'}
      feedback={phase === 'success' || phase === 'error' ? phase : null}
      onClick={() => void run()}
    >
      {children}
    </Button>
  )
}
