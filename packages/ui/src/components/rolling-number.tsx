import { Fragment, useEffect, useState } from 'react'

import { useMotionEnabled } from '../motion/motion-env'

const ROLL_OUT_MS = 250

const isDigit = (c: string | undefined): c is string => c != null && c >= '0' && c <= '9'

type Roll = { text: string; from: string | null; gen: number }

/**
 * Animated counter (sidebar badges, tab counts, KPI values).
 *
 * Only the digits that change roll: the new digit drops in from above (100 ms), the old one
 * leaves upwards (250 ms). Strings are compared right-aligned so units stay put when the
 * number gains a digit. First paint (cache or loading → value) never animates; reduced motion
 * renders plain text.
 */
export function RollingNumber({
  value,
  className,
}: {
  value: string | number | null | undefined
  className?: string
}) {
  const text = value == null ? '' : String(value)
  const motion = useMotionEnabled()
  const [roll, setRoll] = useState<Roll>({ text, from: null, gen: 0 })

  if (roll.text !== text) {
    setRoll({
      text,
      from: motion && roll.text !== '' && text !== '' ? roll.text : null,
      gen: roll.gen + 1,
    })
  }

  useEffect(() => {
    if (roll.from == null) return
    const gen = roll.gen
    const id = setTimeout(() => {
      setRoll((current) => (current.gen === gen ? { ...current, from: null } : current))
    }, ROLL_OUT_MS)
    return () => clearTimeout(id)
  }, [roll.from, roll.gen])

  const from = roll.text === text ? roll.from : null
  if (from == null) return <span className={className}>{text}</span>

  const offset = from.length - text.length
  const chars = Array.from(text)
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {chars.map((ch, i) => {
          const old = i + offset >= 0 ? from[i + offset] : undefined
          const slot = chars.length - i
          if (!isDigit(ch) || ch === old) return <Fragment key={slot}>{ch}</Fragment>
          return (
            <span key={`${slot}-${roll.gen}`} className="rolling-slot">
              {isDigit(old) ? <span className="rolling-digit-out">{old}</span> : null}
              <span className="rolling-digit-in">{ch}</span>
            </span>
          )
        })}
      </span>
    </span>
  )
}
