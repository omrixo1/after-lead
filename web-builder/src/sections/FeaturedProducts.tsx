import { useEffect, useState } from 'react'

import { ProductCard, ProductCardSkeleton } from '@/blocks/ProductCard'
import { StoreText } from '@/components/StoreText'
import { buildSectionShell } from '@/lib/appearance-style'
import { bool, str } from '@/lib/props'
import { hydrateProductQuery } from '@/products/hydrateQuery'
import { parseProductQuery } from '@/products/parseProductQuery'
import type { Product } from '@/products/types'
import type { SectionComponentProps } from '@/types'

export function FeaturedProductsSection({ props, theme }: SectionComponentProps) {
  const title = str(props.title, 'Nos produits phares')
  const subtitle = str(props.subtitle)
  const columns = Math.min(4, Math.max(2, Number(str(props.columns, '3')) || 3))
  const mobileColumns = Math.min(2, columns)
  const showPrice = bool(props.showPrice, true)
  const showBadge = bool(props.showBadge, true)
  const showQuantity = bool(props.showQuantity, true)
  const ctaLabel = str(props.ctaLabel, 'Commander')

  const productQuery = parseProductQuery(props.productQuery)

  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)

    void hydrateProductQuery(productQuery).then((result) => {
      if (!cancelled) {
        setProducts(result)
        setLoading(false)
      }
    })

    return () => {
      cancelled = true
    }
  }, [
    productQuery.source,
    productQuery.collectionId,
    productQuery.limit,
    productQuery.includeSubcollections,
    productQuery.productIds?.join(','),
  ])

  const flags = { showPrice, showBadge, showQuantity, ctaLabel }
  const skeletonCount = productQuery.limit || 3
  const shell = buildSectionShell(props, theme)

  return (
    <section id={shell.id} className="store-section" style={shell.style}>
      <div
        className={`${shell.contentClassName} ${shell.contentAlignClass}`}
       
      >
        <div className="mb-8 text-center">
          <StoreText
            fieldKey="title"
            props={props}
            theme={theme}
            as="h2"
            className="store-heading text-2xl font-bold sm:text-3xl"
            style={{
              fontSize: `calc(var(--store-font-size) * var(--store-heading-scale) * 1.5)`,
            }}
          >
            {title}
          </StoreText>
          {subtitle ? (
            <StoreText
              fieldKey="subtitle"
              props={props}
              theme={theme}
              as="p"
              className="store-muted mt-2"
            >
              {subtitle}
            </StoreText>
          ) : null}
        </div>

        {loading ? (
          <div
            className="store-product-grid grid gap-4"
            style={
              {
                '--store-product-columns': columns,
                '--store-product-columns-mobile': mobileColumns,
              } as React.CSSProperties
            }
          >
            {Array.from({ length: skeletonCount }, (_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        ) : (
          <div
            className="store-product-grid grid gap-4"
            style={
              {
                '--store-product-columns': columns,
                '--store-product-columns-mobile': mobileColumns,
              } as React.CSSProperties
            }
          >
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                flags={flags}
                sectionProps={props}
                theme={theme}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
