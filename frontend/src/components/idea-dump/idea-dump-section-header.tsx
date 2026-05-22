import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

type IdeaDumpSectionHeaderProps = {
  id: string
  title: ReactNode
  action?: ReactNode
  className?: string
}

export function IdeaDumpSectionHeader({ id, title, action, className }: IdeaDumpSectionHeaderProps) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-3', className)}>
      <h2 id={id} className="text-lg font-bold text-[#121212] dark:text-foreground">
        {title}
      </h2>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}
