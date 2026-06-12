import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'

import { StoreText } from '@/components/StoreText'
import { formatPrice } from '@/products/formatPrice'
import type { Product } from '@/products/types'
import type { Theme } from '@/types'

export type ProductCardDisplayFlags = {
  showPrice: boolean
  showBadge: boolean
  showQuantity: boolean
  ctaLabel: string
}

function QuantityStepper({ disabled }: { disabled?: boolean }) {
  const [qty, setQty] = useState(1)

  return (
    <div
      className="flex shrink-0 items-center rounded-lg border"
      style={{ borderColor: 'var(--store-border)' }}
    >
      <button
        type="button"
        className="flex size-9 items-center justify-center transition-opacity hover:opacity-70 disabled:opacity-40"
        disabled={disabled || qty <= 1}
        aria-label="Diminuer la quantité"
        onClick={() => setQty((n) => Math.max(1, n - 1))}
      >
        <Minus className="size-3.5" strokeWidth={2} />
      </button>
      <span className="w-8 text-center text-sm font-semibold tabular-nums">{qty}</span>
      <button
        type="button"
        className="flex size-9 items-center justify-center transition-opacity hover:opacity-70 disabled:opacity-40"
        disabled={disabled}
        aria-label="Augmenter la quantité"
        onClick={() => setQty((n) => n + 1)}
      >
        <Plus className="size-3.5" strokeWidth={2} />
      </button>
    </div>
  )
}

type ProductCardProps = {
  product: Product
  flags: ProductCardDisplayFlags
  sectionProps?: Record<string, unknown>
  theme?: Theme
}

function promoBadge(product: Product): string | null {
  if (
    product.compareAtPrice != null &&
    product.compareAtPrice > product.price
  ) {
    return 'Promo'
  }
  return null
}

export function ProductCard({ product, flags, sectionProps, theme }: ProductCardProps) {
  const badge = flags.showBadge ? promoBadge(product) : null
  const outOfStock = !product.inStock

  return (
    <article
      className="overflow-hidden ring-1"
      style={{
        borderRadius: 'var(--store-radius)',
        backgroundColor: 'var(--store-surface)',
        borderColor: 'var(--store-border)',
      }}
    >
      <div className="relative aspect-[4/3] bg-[var(--store-border)]">
        {product.image ? (
          <img
            src={product.image}
            alt={product.title}
            className="size-full object-cover"
          />
        ) : (
          <div className="store-muted flex size-full items-center justify-center text-xs">
            Image produit
          </div>
        )}
        {badge ? (
          <span
            className="absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-semibold shadow-sm"
            style={{
              backgroundColor: 'var(--store-primary)',
              color: 'var(--store-background)',
            }}
          >
            {sectionProps && theme ? (
              <StoreText fieldKey="productBadge" props={sectionProps} theme={theme}>
                {badge}
              </StoreText>
            ) : (
              badge
            )}
          </span>
        ) : null}
      </div>
      <div className="space-y-2 p-4">
        <h3 className="store-heading font-semibold">
          {sectionProps && theme ? (
            <StoreText fieldKey="productTitle" props={sectionProps} theme={theme}>
              {product.title}
            </StoreText>
          ) : (
            product.title
          )}
        </h3>
        {flags.showPrice ? (
          <div className="space-y-0.5">
            <p className="text-lg font-bold" style={{ color: 'var(--store-primary)' }}>
              {formatPrice(product.price)}
            </p>
            {product.compareAtPrice != null &&
            product.compareAtPrice > product.price ? (
              <p className="store-muted text-xs line-through">
                {formatPrice(product.compareAtPrice)}
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="store-btn store-btn-primary min-w-0 flex-1"
            disabled={outOfStock}
            style={outOfStock ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
          >
            {outOfStock ? (
              'Rupture'
            ) : sectionProps && theme ? (
              <StoreText fieldKey="ctaLabel" props={sectionProps} theme={theme}>
                {flags.ctaLabel}
              </StoreText>
            ) : (
              flags.ctaLabel
            )}
          </button>
          {flags.showQuantity ? <QuantityStepper disabled={outOfStock} /> : null}
        </div>
      </div>
    </article>
  )
}

export function ProductCardSkeleton() {
  return (
    <article
      className="overflow-hidden ring-1 animate-pulse"
      style={{
        borderRadius: 'var(--store-radius)',
        backgroundColor: 'var(--store-surface)',
        borderColor: 'var(--store-border)',
      }}
    >
      <div className="aspect-[4/3] bg-[var(--store-border)]" />
      <div className="space-y-3 p-4">
        <div className="h-4 w-3/4 rounded bg-[var(--store-border)]" />
        <div className="h-5 w-1/3 rounded bg-[var(--store-border)]" />
        <div className="flex gap-2">
          <div
            className="h-9 min-w-0 flex-1 rounded"
            style={{ backgroundColor: 'var(--store-border)' }}
          />
          <div
            className="h-9 w-24 shrink-0 rounded"
            style={{ backgroundColor: 'var(--store-border)' }}
          />
        </div>
      </div>
    </article>
  )
}
