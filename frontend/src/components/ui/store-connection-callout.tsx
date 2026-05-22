import { Store } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { cn } from '@/lib/utils'

type StoreConnectionCalloutProps = {
  title?: string
  description?: ReactNode
  className?: string
}

export function StoreConnectionCallout({
  title = 'Aucune boutique connectée',
  description = 'Ajoutez une boutique pour accéder à ce module.',
  className,
}: StoreConnectionCalloutProps) {
  return (
    <div
      className={cn(
        'mx-auto max-w-2xl overflow-hidden rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50 via-white to-indigo-50 shadow-sm dark:border-sky-800/70 dark:from-sky-950/25 dark:via-card dark:to-indigo-950/20',
        className,
      )}
    >
      <div className="flex items-start gap-3 border-b border-sky-100/80 px-5 py-4 dark:border-sky-900/40">
        <div className="mt-0.5 rounded-lg bg-sky-100 p-1.5 text-sky-700 dark:bg-sky-900/50 dark:text-sky-200">
          <Store className="size-4" aria-hidden />
        </div>
        <div>
          <p className="text-sm font-semibold text-sky-900 dark:text-sky-100">{title}</p>
          <p className="mt-1 text-xs text-sky-700/90 dark:text-sky-200/90">{description}</p>
        </div>
      </div>
      <div className="px-5 py-4">
        <Link
          to="/integrations/shopify"
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-50 dark:border-sky-700 dark:bg-transparent dark:text-sky-200 dark:hover:bg-sky-950/30"
        >
          Ouvrir Settings
          <span aria-hidden>→</span>
          <span>Boutique</span>
        </Link>
      </div>
    </div>
  )
}
