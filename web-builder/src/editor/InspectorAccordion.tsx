import type { ReactNode } from 'react'

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { cn } from '@/lib/utils'

type InspectorAccordionProps = {
  sections: Array<{
    id: string
    title: string
    children: ReactNode
    hidden?: boolean
  }>
  defaultOpen?: string[]
  openValues?: string[]
  onOpenChange?: (open: string[]) => void
}

export function InspectorAccordion({
  sections,
  defaultOpen,
  openValues,
  onOpenChange,
}: InspectorAccordionProps) {
  const visible = sections.filter((s) => !s.hidden)
  if (visible.length === 0) return null

  const accordionProps =
    openValues !== undefined
      ? {
          value: openValues,
          onValueChange: (v: string | string[]) =>
            onOpenChange?.(Array.isArray(v) ? v : [v]),
        }
      : { defaultValue: defaultOpen ?? visible.map((s) => s.id) }

  return (
    <Accordion
      type="multiple"
      className="space-y-2"
      {...accordionProps}
    >
      {visible.map((section) => (
        <AccordionItem
          key={section.id}
          value={section.id}
          className="overflow-hidden rounded-lg border border-border/80 bg-muted/20 px-0 last:border-b"
        >
          <AccordionTrigger className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground hover:no-underline hover:text-foreground [&[data-state=open]]:text-foreground">
            {section.title}
          </AccordionTrigger>
          <AccordionContent className={cn('px-3 pb-3 pt-0')}>
            {section.children}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  )
}
