import type { ReactNode } from 'react'

import { Button } from '@afterlead/ui'

import { cn } from '@/lib/utils'
import { px } from '@/pages/products/products-shared'

export function ProductsPageHeader({
 title,
 action,
}: {
 title: string
 /** Kept for call-site compat — not shown. */
 description?: string
 action?: ReactNode
}) {
 return (
 <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
 <div className="min-w-0">
 <h1 className={px.title}>{title}</h1>
 </div>
 {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
 </div>
 )
}

export function ProductsKpis({
 items,
}: {
 items: Array<{
 key: string
 label: string
 value: ReactNode
 tone?: 'neutral' | 'amber' | 'red' | 'green'
 onClick?: () => void
 }>
}) {
 return (
 <div className="mb-4 grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
 {items.map((it) => {
 const inner = (
 <>
 <div className={px.kpiLabel}>{it.label}</div>
 <div
 className={cn(
 px.kpiValue,
 it.tone === 'amber' && 'text-tone-warning-fg text-tone-warning',
 it.tone === 'red' && 'text-tone-critical-fg text-tone-critical',
 it.tone === 'green' && 'text-tone-success-fg text-tone-success',
 )}
 >
 {it.value}
 </div>
 </>
 )
 return it.onClick ? (
 <Button
 key={it.key}
 type="button"
 variant="ghost"
 onClick={it.onClick}
 className={cn(
 px.kpiCard,
 'h-auto justify-start text-start font-normal transition hover:border-default hover:border-default',
 )}
 >
 <span>{inner}</span>
 </Button>
 ) : (
 <div key={it.key} className={px.kpiCard}>
 {inner}
 </div>
 )
 })}
 </div>
 )
}

/**
 * @deprecated Prefer global `toast` from `@afterlead/ui`.
 * Local render is a no-op — messages are pushed by `useProductsToast`.
 */
export function ProductsToast(_props: {
 toast: { message: string; tone: 'success' | 'error' } | null
 onDismiss: () => void
}) {
 return null
}

export function ProductsEmpty({ message }: { message: string }) {
 return (
 <div
 className={cn(
 px.card,
 'px-4 py-10 text-center text-body-md text-ink-secondary text-ink-disabled',
 )}
 >
 {message}
 </div>
 )
}
