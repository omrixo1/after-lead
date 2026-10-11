import { MoreHorizontal } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { academyCard } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

type AcademyPanelProps = {
  title: string
  description?: string
  /** Contenu principal */
  children: ReactNode
  className?: string
  /** Masquer le bouton ⋯ */
  hideMenu?: boolean
}

export function AcademyPanel({
  title,
  description,
  children,
  className,
  hideMenu,
}: AcademyPanelProps) {
  return (
    <article className={cn(academyCard, 'flex flex-col overflow-hidden', className)}>
      <header className="flex items-start justify-between gap-3 px-6 pb-1 pt-6">
        <div className="min-w-0 space-y-0.5">
          <h3 className="text-base font-semibold tracking-tight text-[#1F2937] dark:text-foreground">
            {title}
          </h3>
          {description ? (
            <p className="text-sm text-[#6B7280] dark:text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {!hideMenu ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 shrink-0 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-muted"
            aria-label="More options"
          >
            <MoreHorizontal className="size-4" />
          </Button>
        ) : null}
      </header>
      <div className="px-6 pb-6 pt-3">{children}</div>
    </article>
  )
}
