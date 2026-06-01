'use client'

import {
  motion,
  useInView,
  useReducedMotion,
  type HTMLMotionProps,
  type Variants,
} from 'framer-motion'
import { useRef, type AnchorHTMLAttributes, type ReactNode } from 'react'

import {
  fadeUpBlur,
  staggerContainer,
  viewportOnce,
} from '@/lib/motion'
import { useScrollReveal } from '@/lib/use-scroll-motion'

type RevealProps = {
  children: ReactNode
  className?: string
  delay?: number
  as?: 'div' | 'section' | 'article' | 'footer' | 'h1' | 'h2' | 'h3' | 'p' | 'span' | 'a'
  variants?: Variants
  once?: boolean
}

export function Reveal({
  children,
  className,
  delay = 0,
  as = 'div',
  variants = fadeUpBlur,
  once = true,
}: RevealProps) {
  const ref = useRef(null)
  const inView = useInView(ref, viewportOnce)
  const reduceMotion = useReducedMotion()
  const Component = motion[as]

  if (reduceMotion) {
    const Tag = as
    return (
      <Tag ref={ref as never} className={className}>
        {children}
      </Tag>
    )
  }

  return (
    <Component
      ref={ref}
      className={className}
      initial="hidden"
      animate={once ? (inView ? 'show' : 'hidden') : 'show'}
      variants={variants}
      transition={{ delay }}
    >
      {children}
    </Component>
  )
}

type StaggerProps = {
  children: ReactNode
  className?: string
  delay?: number
}

export function Stagger({ children, className, delay = 0 }: StaggerProps) {
  const ref = useRef(null)
  const inView = useInView(ref, viewportOnce)
  const reduceMotion = useReducedMotion()

  if (reduceMotion) {
    return (
      <div ref={ref} className={className}>
        {children}
      </div>
    )
  }

  return (
    <motion.div
      ref={ref}
      className={className}
      initial="hidden"
      animate={inView ? 'show' : 'hidden'}
      variants={staggerContainer}
      transition={{ delayChildren: delay }}
    >
      {children}
    </motion.div>
  )
}

type ScrollRevealProps = {
  children: ReactNode
  className?: string
}

export function ScrollReveal({ children, className }: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()
  const { opacity, y, filter } = useScrollReveal(ref)

  if (reduceMotion) {
    return (
      <div ref={ref} className={className}>
        {children}
      </div>
    )
  }

  return (
    <motion.div
      ref={ref}
      className={className}
      style={{ opacity, y, filter }}
    >
      {children}
    </motion.div>
  )
}

type SectionTitleProps = {
  children: ReactNode
  className?: string
  subtitle?: ReactNode
}

export function SectionTitle({ children, className, subtitle }: SectionTitleProps) {
  const ref = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()
  const { opacity, y, filter, progress } = useScrollReveal(ref)

  if (reduceMotion) {
    return (
      <div ref={ref} className={className}>
        {subtitle ? (
          <p className="mb-3 text-center text-sm font-semibold uppercase tracking-[0.2em] text-brand font-display">
            {subtitle}
          </p>
        ) : null}
        <h2 className="text-center text-2xl font-bold tracking-tight text-foreground sm:text-3xl md:text-4xl">
          {children}
        </h2>
        <div
          className="mx-auto mt-5 h-px w-16 origin-center bg-gradient-to-r from-transparent via-brand/60 to-transparent"
          aria-hidden
        />
      </div>
    )
  }

  return (
    <motion.div ref={ref} className={className} style={{ opacity, y, filter }}>
      {subtitle ? (
        <p className="mb-3 text-center text-sm font-semibold uppercase tracking-[0.2em] text-brand font-display">
          {subtitle}
        </p>
      ) : null}
      <h2 className="text-center text-2xl font-bold tracking-tight text-foreground sm:text-3xl md:text-4xl">
        {children}
      </h2>
      <motion.div
        style={{ scaleX: progress, opacity: progress }}
        className="mx-auto mt-5 h-px w-16 origin-center bg-gradient-to-r from-transparent via-brand/60 to-transparent"
        aria-hidden
      />
    </motion.div>
  )
}

type GlowButtonProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  variant?: 'primary' | 'secondary'
}

const glowButtonBase = {
  primary:
    'touch-manipulation flex h-11 w-full min-h-11 max-w-xs items-center justify-center rounded-lg bg-brand px-7 text-[13px] font-medium text-white shadow-[0_2px_20px_rgba(252,90,49,0.22)] hover:brightness-105 active:scale-[0.98] sm:inline-flex sm:w-auto sm:max-w-none',
  secondary:
    'touch-manipulation flex h-11 w-full min-h-11 max-w-xs items-center justify-center rounded-lg border border-border bg-transparent px-7 text-[13px] font-medium text-muted-foreground hover:border-brand/30 hover:text-foreground active:scale-[0.98] sm:inline-flex sm:w-auto sm:max-w-none',
} as const

export function GlowButton({
  variant = 'primary',
  className = '',
  children,
  ...props
}: GlowButtonProps) {
  return (
    <a className={`${glowButtonBase[variant]} ${className}`} {...props}>
      {children}
    </a>
  )
}
