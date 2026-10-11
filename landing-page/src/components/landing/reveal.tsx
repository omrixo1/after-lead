'use client'

import {
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ElementType,
  type ReactNode,
  type Ref,
} from 'react'

import { cn } from '@/lib/cn'
import { isLowPowerDevice } from '@/lib/landing-perf'

import './reveal.css'

const REVEAL_PRESETS = {
  default: {
    rootMargin: '0px 0px -6% 0px',
    threshold: 0.2,
  },
  'docs-section': {
    rootMargin: '120px 0px -10% 0px',
    threshold: [0, 0.05, 0.12] as number[],
  },
} as const

export type RevealPreset = keyof typeof REVEAL_PRESETS

type RevealVariant = 'fade-up' | 'fade-up-sm' | 'slide-left' | 'slide-right' | 'scale-in'

type RevealAs =
  | 'div'
  | 'section'
  | 'article'
  | 'footer'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'p'
  | 'span'
  | 'a'
  | 'ul'
  | 'li'
  | 'button'

type RevealOptions = {
  once?: boolean
  onVisible?: () => void
  preset?: RevealPreset
}

type ObserverEntry = {
  once: boolean
  onVisible?: () => void
}

const observerByPreset = new Map<RevealPreset, IntersectionObserver>()
const observerTargets = new WeakMap<Element, ObserverEntry & { preset: RevealPreset }>()

function getObserverForPreset(preset: RevealPreset): IntersectionObserver | null {
  if (typeof window === 'undefined') return null

  const existing = observerByPreset.get(preset)
  if (existing) return existing

  const config = REVEAL_PRESETS[preset]
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const el = entry.target
        const meta = observerTargets.get(el)
        if (!meta) continue

        el.classList.add('is-visible')
        meta.onVisible?.()

        if (meta.once) {
          observer.unobserve(el)
          observerTargets.delete(el)
        }
      }
    },
    { root: null, rootMargin: config.rootMargin, threshold: config.threshold },
  )

  observerByPreset.set(preset, observer)
  return observer
}

function observeElement(el: Element, options: RevealOptions & { preset?: RevealPreset }) {
  if (isLowPowerDevice()) {
    el.classList.add('is-visible')
    options.onVisible?.()
    return () => {}
  }

  const preset = options.preset ?? 'default'
  const observer = getObserverForPreset(preset)
  if (!observer) {
    el.classList.add('is-visible')
    options.onVisible?.()
    return () => {}
  }

  observerTargets.set(el, {
    once: options.once ?? true,
    onVisible: options.onVisible,
    preset,
  })
  observer.observe(el)

  return () => {
    observer.unobserve(el)
    observerTargets.delete(el)
  }
}

function useRevealElement<T extends HTMLElement>(
  options: RevealOptions & { preset?: RevealPreset } = {},
): Ref<T> {
  const ref = useRef<T>(null)
  const onVisibleRef = useRef(options.onVisible)
  onVisibleRef.current = options.onVisible
  const preset = options.preset ?? 'default'

  useEffect(() => {
    const el = ref.current
    if (!el) return

    return observeElement(el, {
      once: options.once ?? true,
      preset,
      onVisible: () => onVisibleRef.current?.(),
    })
  }, [options.once, preset])

  return ref
}

export function usePrefersReducedMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduceMotion(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  return reduceMotion
}

/** True once the element has entered the viewport (shared IO). */
export function useRevealInView<T extends HTMLElement = HTMLDivElement>(
  options: RevealOptions = {},
): [Ref<T>, boolean] {
  const [visible, setVisible] = useState(false)
  const ref = useRevealElement<T>({
    ...options,
    onVisible: () => {
      setVisible(true)
      options.onVisible?.()
    },
  })
  return [ref, visible]
}

/** Visible tant que l’élément est dans le viewport (pour pause timers, etc.). */
export function useElementInView<T extends HTMLElement = HTMLDivElement>(
  rootMargin = '0px 0px -10% 0px',
  threshold = 0.08,
): [Ref<T>, boolean] {
  const [visible, setVisible] = useState(false)
  const ref = useRef<T>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    if (isLowPowerDevice()) {
      setVisible(true)
      return
    }

    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { root: null, rootMargin, threshold },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [rootMargin, threshold])

  return [ref, visible]
}

const variantClass: Record<RevealVariant, string> = {
  'fade-up': '',
  'fade-up-sm': 'landing-reveal--fade-up-sm',
  'slide-left': 'landing-reveal--slide-left',
  'slide-right': 'landing-reveal--slide-right',
  'scale-in': 'landing-reveal--scale-in',
}

type RevealProps<T extends RevealAs> = {
  children?: ReactNode
  className?: string
  delay?: number
  as?: T
  variant?: RevealVariant
  preset?: RevealPreset
  once?: boolean
  onVisible?: () => void
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children' | 'className'>

export function Reveal<T extends RevealAs = 'div'>({
  children,
  className,
  delay = 0,
  as,
  variant = 'fade-up',
  preset = 'default',
  once = true,
  onVisible,
  style,
  ...rest
}: RevealProps<T>) {
  const Component = (as ?? 'div') as ElementType
  const ref = useRevealElement<HTMLElement>({ once, onVisible, preset })

  return (
    <Component
      ref={ref}
      className={cn(
        'landing-reveal',
        preset === 'docs-section' && 'api-docs-reveal',
        variantClass[variant],
        className,
      )}
      style={{ ...style, '--reveal-delay': `${delay}ms` } as CSSProperties}
      {...rest}
    >
      {children}
    </Component>
  )
}

type ScrollRevealProps = {
  children: ReactNode
  className?: string
}

export function ScrollReveal({ children, className }: ScrollRevealProps) {
  return (
    <Reveal className={className}>
      {children}
    </Reveal>
  )
}

type StaggerProps = {
  children: ReactNode
  className?: string
  as?: 'div' | 'ul'
}

export function Stagger({ children, className, as = 'div' }: StaggerProps) {
  const Component = as
  const ref = useRevealElement<HTMLElement>({})

  return (
    <Component ref={ref as never} className={cn('landing-stagger', 'landing-reveal', className)}>
      {children}
    </Component>
  )
}

type SectionTitleProps = {
  children: ReactNode
  className?: string
  subtitle?: ReactNode
}

export function SectionTitle({ children, className, subtitle }: SectionTitleProps) {
  const ref = useRevealElement<HTMLDivElement>({})

  return (
    <div ref={ref} className={cn('landing-section-title', 'landing-reveal', className)}>
      {subtitle ? (
        <p className="mb-3 text-center text-sm font-semibold uppercase tracking-[0.2em] text-brand font-display">
          {subtitle}
        </p>
      ) : null}
      <h2 className="text-center text-2xl font-bold tracking-tight text-foreground sm:text-3xl md:text-4xl">
        {children}
      </h2>
      <div
        className="landing-section-title__line mx-auto mt-5 h-px w-16 origin-center bg-gradient-to-r from-transparent via-brand/60 to-transparent"
        aria-hidden
      />
    </div>
  )
}
