import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '../cn'

const cardVariants = cva('text-ink', {
  variants: {
    variant: {
      /** §5 outer card — radius 20, no border, card shadow, padding 16 */
      default: 'rounded-[20px] border-0 bg-surface p-4 shadow-card',
      /** Inner tile — radius 12, surface-secondary, no border, no shadow */
      subtle: 'rounded-[20px] bg-surface shadow-card border-0-secondary p-3 shadow-none',
      /** Flat surface without padding (compose your own) */
      bare: 'rounded-[20px] border-0 bg-surface shadow-card',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
})

export type CardProps = {
  children?: ReactNode
  className?: string
  style?: CSSProperties
} & VariantProps<typeof cardVariants> &
  Omit<ComponentProps<'div'>, 'children' | 'className' | 'style'>

/** Shopify §5 Card — never nest a bordered card inside another bordered card. */
function Card({ children, className, variant = 'default', style, ...props }: CardProps) {
  return (
    <div data-slot="card" data-variant={variant ?? 'default'} style={style} className={cn(cardVariants({ variant }), className)} {...props}>
      {children}
    </div>
  )
}

function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-header" className={cn('mb-3 flex flex-wrap items-center gap-1.5', className)} {...props} />
}

function CardTitle({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-title" className={cn('text-heading-md text-ink', className)} {...props} />
}

function CardDescription({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-description" className={cn('text-body-sm text-ink-secondary', className)} {...props} />
}

function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-content" className={cn('min-w-0', className)} {...props} />
}

function CardFooter({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-footer" className={cn('mt-3 flex items-center gap-2', className)} {...props} />
}

function CardAction({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-action" className={cn('ms-auto shrink-0', className)} {...props} />
}

export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, CardAction, cardVariants }
