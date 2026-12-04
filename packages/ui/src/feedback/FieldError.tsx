import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'

import { cn } from '../cn'
import { useMotionEnabled } from '../motion/motion-env'
import { MOTION_TRANSITION } from '../motion/tokens'

/** Invalid field wrapper: gentle shake + red border fade + sliding error text. */
export function FieldError({
  error,
  children,
  className,
  id,
}: {
  error?: string | null
  children: ReactNode
  className?: string
  id?: string
}) {
  const enabled = useMotionEnabled()
  const invalid = Boolean(error)

  return (
    <div className={cn('relative', invalid && 'al-shake', className)}>
      <div
        className={cn(
          'transition-[box-shadow,border-color] duration-200 ease-out',
          invalid && '[&_input]:border-red-500 [&_input]:ring-2 [&_input]:ring-red-500/20',
          invalid && '[&_textarea]:border-red-500 [&_select]:border-red-500',
        )}
      >
        {children}
      </div>
      <AnimatePresence initial={false}>
        {error ? (
          <motion.p
            id={id}
            key={error}
            role="alert"
            className="al-field-error mt-1 text-body-sm text-red-600 dark:text-red-300"
            initial={enabled ? { opacity: 0, y: -4 } : false}
            animate={{ opacity: 1, y: 0 }}
            exit={enabled ? { opacity: 0, y: -2 } : { opacity: 0 }}
            transition={enabled ? MOTION_TRANSITION.base : { duration: 0 }}
          >
            {error}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  )
}

/** Scroll the first `[aria-invalid=true]` or `.al-field-error` into view. */
export function scrollToFirstError(root?: ParentNode | null) {
  const scope = root ?? document
  const el =
    scope.querySelector<HTMLElement>('[aria-invalid="true"]') ??
    scope.querySelector<HTMLElement>('.al-field-error')
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
