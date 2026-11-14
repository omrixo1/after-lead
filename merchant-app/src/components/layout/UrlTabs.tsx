import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

export type UrlTabDef = {
  id: string
  label: string
}

/** URL-driven tabs (`?tab=`). Default = first tab when param missing/invalid. */
export function UrlTabs({
  tabs,
  param = 'tab',
  className,
  listClassName,
  children,
}: {
  tabs: readonly UrlTabDef[]
  param?: string
  className?: string
  listClassName?: string
  children: (tab: string) => ReactNode
}) {
  const [params, setParams] = useSearchParams()
  const raw = params.get(param)
  const active = tabs.some((t) => t.id === raw) ? (raw as string) : tabs[0]!.id

  function setTab(id: string) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (id === tabs[0]!.id) next.delete(param)
        else next.set(param, id)
        return next
      },
      { replace: true },
    )
  }

  return (
    <Tabs value={active} onValueChange={setTab} className={cn('flex min-h-0 flex-1 flex-col gap-3', className)}>
      <TabsList className={cn('w-fit shrink-0', listClassName)}>
        {tabs.map((t) => (
          <TabsTrigger key={t.id} value={t.id}>
            {t.label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={active} className="mt-0 flex min-h-0 flex-1 flex-col outline-none">
        {children(active)}
      </TabsContent>
    </Tabs>
  )
}
