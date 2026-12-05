import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '../cn'

const cardVariants = cva('', {
  variants: {
    variant: {
      /** §5 outer card — radius 20, no border, card shadow, padding 16 */
      default: 'rounded-[20px] border-0 bg-surface-2 p-4 shadow-card',
      /** Inner tile — radius 12, surface-secondary, no border, no shadow */
      subtle: 'rounded-xl border-0 bg-surface-secondary p-3 shadow-none',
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
    <div
      data-slot="card"
      data-variant={variant ?? 'default'}
      style={style}
      className={cn(cardVariants({ variant }), className)}
      {...props}
    >
      {children}
    </div>
  )
}

export { Card, cardVariants }
