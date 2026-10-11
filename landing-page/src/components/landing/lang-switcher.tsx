'use client'

import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'

import { LOCALES } from '@/lib/i18n'
import { cn } from '@/lib/cn'
import { LANDING_BTN_RADIUS } from '@/lib/landing-radius'

import { useLocale } from './preferences-provider'

import './lang-switcher.css'

type LangSwitcherProps = {
  className?: string
  placement?: 'bottom' | 'top'
  size?: 'default' | 'compact' | 'floating'
  variant?: 'default' | 'nav'
  isDark?: boolean
}

const floatingLocaleGlass =
  'bg-white/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] ring-1 ring-inset ring-black/[0.06] dark:bg-white/[0.12] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] dark:ring-white/15'

const floatingLocaleGlassSelected =
  'bg-brand/20 text-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.5),0_0_18px_rgba(252,90,49,0.3)] ring-brand/25 dark:bg-brand/25 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_0_18px_rgba(252,90,49,0.35)] dark:ring-brand/30'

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

function LocaleOption({
  label,
  native,
  selected,
  onSelect,
  index,
  compact = false,
}: {
  label: string
  native: string
  selected: boolean
  onSelect: () => void
  index: number
  compact?: boolean
}) {
  if (compact) {
    return (
      <button
        type="button"
        role="option"
        aria-selected={selected}
        aria-label={native}
        onClick={onSelect}
        style={{ '--lang-opt-delay': `${40 + index * 55}ms` } as CSSProperties}
        className={cn(
          'lang-switcher-option flex size-11 shrink-0 items-center justify-center text-[11px] font-semibold tracking-wide transition-colors duration-200 font-display',
          floatingLocaleGlass,
          'border-b border-white/10 last:border-b-0 dark:border-white/[0.08]',
          selected
            ? floatingLocaleGlassSelected
            : 'text-muted-foreground hover:bg-white/70 hover:text-foreground dark:hover:bg-white/[0.12]',
        )}
      >
        {label}
      </button>
    )
  }

  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      aria-label={native}
      onClick={onSelect}
      style={{ '--lang-opt-delay': `${40 + index * 55}ms` } as CSSProperties}
      className={cn(
        'lang-switcher-option flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-[13px] transition-colors duration-200',
        selected
          ? 'bg-brand/10 text-foreground'
          : 'text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground',
      )}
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
}

export function LangSwitcher({
  className = '',
  placement = 'bottom',
  size = 'default',
  variant = 'default',
  isDark = false,
}: LangSwitcherProps) {
  const { locale, setLocale, t } = useLocale()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()

  const activeLocale = LOCALES.find((item) => item.code === locale)
  const isFloating = size === 'floating'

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
    variant === 'nav'
      ? cn(
          `size-9 ${LANDING_BTN_RADIUS} ring-1 ring-inset transition-all duration-300`,
          isDark
            ? 'bg-white/[0.05] text-white/72 ring-white/[0.14] hover:bg-white/[0.1] hover:text-white hover:ring-white/28 hover:shadow-[0_0_20px_rgba(255,255,255,0.05)]'
            : 'bg-foreground/[0.035] text-foreground/55 ring-foreground/[0.1] hover:bg-foreground/[0.06] hover:text-foreground hover:ring-foreground/20',
          open &&
            (isDark
              ? 'bg-white/[0.1] text-white ring-white/30 shadow-[0_0_20px_rgba(252,90,49,0.12)]'
              : 'bg-brand/8 text-brand ring-brand/25 shadow-[0_4px_20px_rgba(252,90,49,0.12)]'),
        )
      : size === 'floating'
        ? 'size-11 rounded-none border-0 bg-transparent text-muted-foreground shadow-none hover:bg-foreground/[0.06] hover:text-brand'
        : size === 'compact'
          ? `size-10 ${LANDING_BTN_RADIUS} border border-border bg-surface-elevated text-muted-foreground shadow-[0_8px_32px_rgba(0,0,0,0.18)] hover:border-brand/30 hover:text-brand`
          : `size-9 ${LANDING_BTN_RADIUS} border border-border bg-surface-elevated/80 text-muted-foreground hover:border-brand/30 hover:text-foreground`

  const menuPositionClass =
    placement === 'top'
      ? 'bottom-full mb-2 origin-bottom lang-switcher-menu--top'
      : 'top-full mt-2 origin-top'

  const renderLocaleOptions = (compact: boolean) =>
    LOCALES.map(({ code, label, native }, index) => (
      <LocaleOption
        key={code}
        label={label}
        native={native}
        selected={locale === code}
        index={index}
        compact={compact}
        onSelect={() => {
          setLocale(code)
          setOpen(false)
        }}
      />
    ))

  if (isFloating) {
    return (
      <div ref={rootRef} className={cn('flex w-11 flex-col', className)}>
        <div
          className={cn(
            'lang-switcher-floating-panel',
            open && 'lang-switcher-floating-panel--open',
          )}
        >
          <div className="lang-switcher-floating-panel__inner">
            <div
              id={listboxId}
              role="listbox"
              aria-label={t.lang.label}
              className="lang-switcher-floating-glass flex w-11 flex-col border-b border-white/10 bg-white/90 dark:border-white/[0.08] dark:bg-[#0a0a0a]/92"
            >
              {renderLocaleOptions(true)}
            </div>
          </div>
        </div>

        <button
          type="button"
          aria-label={t.lang.label}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listboxId}
          onClick={() => setOpen((value) => !value)}
          className={cn(
            'inline-flex w-11 items-center justify-center transition-colors duration-200',
            triggerClass,
            open && cn(floatingLocaleGlass, floatingLocaleGlassSelected),
          )}
        >
          <span className={cn('lang-switcher-globe', open && 'lang-switcher-globe--open')}>
            <GlobeIcon className="size-5" />
          </span>
        </button>

        <span className="sr-only">
          {t.lang.label}
          {activeLocale ? `: ${activeLocale.native}` : ''}
        </span>
      </div>
    )
  }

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
        <GlobeIcon className={size === 'compact' ? 'size-5' : 'size-[18px]'} />
      </button>

      <div
        id={listboxId}
        role="listbox"
        aria-label={t.lang.label}
        aria-hidden={!open}
        className={cn(
          'lang-switcher-menu lang-switcher-menu--glass absolute end-0 z-[70] min-w-[10.5rem] p-1',
          LANDING_BTN_RADIUS,
          menuPositionClass,
          open && 'lang-switcher-menu--open',
          variant === 'nav'
            ? isDark
              ? 'border border-white/12 bg-[#0a0a0a]/96 shadow-[0_20px_48px_rgba(0,0,0,0.45)]'
              : 'border border-foreground/10 bg-white/98 shadow-[0_20px_48px_rgba(15,23,42,0.12)]'
            : 'border border-border bg-surface-elevated/98 shadow-[0_16px_40px_rgba(0,0,0,0.18)]',
        )}
      >
        {renderLocaleOptions(false)}
      </div>

      <span className="sr-only">
        {t.lang.label}
        {activeLocale ? `: ${activeLocale.native}` : ''}
      </span>
    </div>
  )
}
