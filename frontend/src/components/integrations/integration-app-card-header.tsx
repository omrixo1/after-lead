import type { ReactNode } from 'react'

type IntegrationAppCardHeaderProps = {
  icon: ReactNode
  title: string
  description: string
  status: ReactNode
}

export function IntegrationAppCardHeader({
  icon,
  title,
  description,
  status,
}: IntegrationAppCardHeaderProps) {
  return (
    <header className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {icon}
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold text-[#1F2937] dark:text-foreground">{title}</h2>
            <p className="text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">{description}</p>
          </div>
        </div>
        <div className="shrink-0 self-start">{status}</div>
      </div>
    </header>
  )
}
