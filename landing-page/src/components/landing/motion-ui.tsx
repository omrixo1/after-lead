'use client'

import type { AnchorHTMLAttributes, ReactNode } from 'react'

import { LANDING_BTN_RADIUS } from '@/lib/landing-radius'

export { Reveal, ScrollReveal, SectionTitle, Stagger } from './reveal'

type GlowButtonProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  variant?: 'primary' | 'secondary'
}

const glowButtonBase = {
  primary: `touch-manipulation flex h-11 w-full min-h-11 max-w-xs items-center justify-center ${LANDING_BTN_RADIUS} bg-brand px-7 text-[13px] font-medium text-white shadow-[0_2px_20px_rgba(252,90,49,0.22)] hover:brightness-105 active:scale-[0.98] sm:inline-flex sm:w-auto sm:max-w-none`,
  secondary: `touch-manipulation flex h-11 w-full min-h-11 max-w-xs items-center justify-center ${LANDING_BTN_RADIUS} border border-border bg-transparent px-7 text-[13px] font-medium text-muted-foreground hover:border-brand/30 hover:text-foreground active:scale-[0.98] sm:inline-flex sm:w-auto sm:max-w-none`,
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
