import type { ReactNode } from 'react'

type IntegrationAppCardHeaderProps = {
  icon: ReactNode
  title: string
  description: string
  status: ReactNode
  /** Actions (ex. Voir Meta Ads, Synchroniser) — alignées à droite, même ligne que le titre. */
  actions?: ReactNode
}

export function IntegrationAppCardHeader({
  icon,
  title,
  description,
  status,
  actions,
}: IntegrationAppCardHeaderProps) {
  return (
    <header className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {icon}
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold text-[#1F2937] dark:text-foreground">{title}</h2>
            <p className="text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">{description}</p>
          </div>
        </div>
        {status || actions ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 self-start">
            {status}
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  )
}
