import { BrandChip, type BrandChipData } from '@/components/BrandChip'
import { cn } from '@/lib/utils'

const MAX_VISIBLE = 3

/** Brand chips for catalogue / stock rows: max 3, then « +N ». */
export function BrandChipsList({
  brands,
  className,
  empty = '—',
}: {
  brands: BrandChipData[] | null | undefined
  className?: string
  empty?: string
}) {
  const list = brands?.filter((b) => b?.name) ?? []
  if (!list.length) {
    return <span className={cn('text-body-sm text-content-tertiary', className)}>{empty}</span>
  }
  const shown = list.slice(0, MAX_VISIBLE)
  const rest = list.length - shown.length
  const overflowTitle = rest > 0 ? list.slice(MAX_VISIBLE).map((b) => b.name).join(', ') : undefined
  return (
    <span className={cn('inline-flex max-w-full flex-wrap items-center gap-1', className)}>
      {shown.map((b) => (
        <BrandChip key={b.id} boutique={b} />
      ))}
      {rest > 0 ? (
        <span
          className="rounded-full bg-surface-secondary px-1.5 py-0.5 text-details text-content-secondary"
          title={overflowTitle}
        >
          +{rest}
        </span>
      ) : null}
    </span>
  )
}
