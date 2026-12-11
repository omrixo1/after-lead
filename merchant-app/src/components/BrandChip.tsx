import { cn } from '@/lib/utils'

export type BrandChipData = {
  id: string
  name: string
  color?: string | null
}

/** Small brand mark + name for company-wide ops rows (Expédition, Préparation, …). */
export function BrandChip({
  boutique,
  className,
}: {
  boutique: BrandChipData | null | undefined
  className?: string
}) {
  if (!boutique?.name) return null
  const color = boutique.color?.trim() || 'var(--brand-orange)'
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-full bg-surface-secondary px-1.5 py-0.5 text-details text-content-secondary',
        className,
      )}
      title={boutique.name}
    >
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
      <span className="truncate">{boutique.name}</span>
    </span>
  )
}
