import type { ComponentType, ReactNode } from 'react'

/** Compact empty state inside a card: icon, one title, one line, one action. */
export function CompactEmpty({
  icon: Icon,
  title,
  line,
  action,
}: {
  icon: ComponentType<{ className?: string }>
  title: string
  line?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-fill">
        <Icon className="size-5 text-content-secondary" />
      </span>
      <p className="text-heading-md text-content">{title}</p>
      {line ? <p className="max-w-sm text-body-sm text-content-secondary">{line}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  )
}
