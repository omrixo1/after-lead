'use client'

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useEffect, useId, useRef, useState } from 'react'

import { EASE_OUT_EXPO } from '@/lib/motion'
import { LOCALES } from '@/lib/i18n'

import { useLocale } from './locale-provider'

type LangSwitcherProps = {
  className?: string
  /** Ouvre vers le haut (contrôles flottants en bas de page). */
  placement?: 'bottom' | 'top'
  size?: 'default' | 'compact' | 'floating'
}

function GlobeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      aria-hidden
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 21a9 9 0 100-18 9 9 0 000 18z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.6 9h16.8M3.6 15h16.8M12 3c2.2 2.4 3.5 5.6 3.5 9s-1.3 6.6-3.5 9c-2.2-2.4-3.5-5.6-3.5-9s1.3-6.6 3.5-9z"
      />
    </svg>
  )
}

export function LangSwitcher({
  className = '',
  placement = 'bottom',
  size = 'default',
}: LangSwitcherProps) {
  const { locale, setLocale, t } = useLocale()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()
  const reduceMotion = useReducedMotion()

  const activeLocale = LOCALES.find((item) => item.code === locale)

  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const triggerClass =
    size === 'floating'
      ? 'size-11 rounded-none border-0 bg-transparent text-muted-foreground shadow-none hover:bg-foreground/[0.06] hover:text-brand'
      : size === 'compact'
        ? 'size-10 rounded-full border border-border bg-surface-elevated text-muted-foreground shadow-[0_8px_32px_rgba(0,0,0,0.18)] hover:border-brand/30 hover:text-brand'
        : 'size-9 rounded-lg border border-border bg-surface-elevated/80 text-muted-foreground hover:border-brand/30 hover:text-foreground'

  const menuPositionClass =
    placement === 'top'
      ? 'bottom-full mb-2 origin-bottom'
      : 'top-full mt-2 origin-top'

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={t.lang.label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex items-center justify-center transition-colors duration-200 ${triggerClass}`}
      >
        <GlobeIcon
          className={
            size === 'floating' || size === 'compact' ? 'size-5' : 'size-[18px]'
          }
        />
      </button>

      <AnimatePresence>
        {open ? (
          <motion.div
            id={listboxId}
            role="listbox"
            aria-label={t.lang.label}
            initial={reduceMotion ? false : { opacity: 0, y: placement === 'top' ? 6 : -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: placement === 'top' ? 6 : -6, scale: 0.98 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className={`absolute end-0 z-[70] min-w-[10.5rem] overflow-hidden rounded-xl border border-border bg-surface-elevated/95 p-1 shadow-[0_16px_40px_rgba(0,0,0,0.18),0_0_24px_rgba(252,90,49,0.06)] backdrop-blur-xl ${menuPositionClass}`}
          >
            {LOCALES.map(({ code, label, native }) => {
              const selected = locale === code
              return (
                <button
                  key={code}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setLocale(code)
                    setOpen(false)
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] transition-colors duration-200 ${
                    selected
                      ? 'bg-brand/10 text-foreground'
                      : 'text-muted-foreground hover:bg-[var(--card-hover)] hover:text-foreground'
                  }`}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium leading-tight">{native}</span>
                    <span className="text-[11px] text-muted-foreground">{label}</span>
                  </span>
                  {selected ? (
                    <span className="size-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                  ) : (
                    <span className="size-1.5 shrink-0" aria-hidden />
                  )}
                </button>
              )
            })}
          </motion.div>
        ) : null}
      </AnimatePresence>

      <span className="sr-only">
        {t.lang.label}
        {activeLocale ? `: ${activeLocale.native}` : ''}
      </span>
    </div>
  )
}
