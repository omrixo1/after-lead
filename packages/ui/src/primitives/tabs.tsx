import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { motion } from 'motion/react'
import { Tabs as TabsPrimitive } from 'radix-ui'

import { cn } from '../cn'
import { useMotionEnabled } from '../motion/motion-env'
import { MOTION_SPRING } from '../motion/tokens'

const TabsCtx = React.createContext<{ value: string; id: string } | null>(null)
const TabsListCtx = React.createContext<{
  variant: 'default' | 'line' | 'segmented'
  indicatorClassName?: string
}>({ variant: 'segmented' })

/**
 * Onglets partagés. Défaut = pastilles tertiaires Shopify (28px, radius full,
 * actif = bg-fill-active). Variante `line` = soulignement (legacy).
 */
function Tabs({
  className,
  orientation = 'horizontal',
  value,
  defaultValue,
  onValueChange,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  const id = React.useId()
  const [innerValue, setInnerValue] = React.useState(defaultValue ?? '')
  const controlled = value !== undefined
  const current = controlled ? value : innerValue
  const ctx = React.useMemo(() => ({ value: current, id }), [current, id])
  return (
    <TabsCtx.Provider value={ctx}>
      <TabsPrimitive.Root
        data-slot="tabs"
        data-orientation={orientation}
        orientation={orientation}
        value={current}
        onValueChange={(next) => {
          if (!controlled) setInnerValue(next)
          onValueChange?.(next)
        }}
        className={cn('group/tabs flex gap-2 data-horizontal:flex-col', className)}
        {...props}
      />
    </TabsCtx.Provider>
  )
}

const tabsListVariants = cva(
  'group/tabs-list inline-flex w-fit items-center justify-center text-ink-secondary group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col',
  {
    variants: {
      variant: {
        /** Shopify tertiary segmented pills */
        segmented: 'h-7 gap-0.5 rounded-full bg-transparent p-0',
        default: 'h-7 gap-0.5 rounded-full bg-transparent p-0',
        line: 'h-8 gap-1 rounded-none bg-transparent p-0',
      },
    },
    defaultVariants: {
      variant: 'segmented',
    },
  },
)

function TabsList({
  className,
  variant = 'segmented',
  indicatorClassName,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> &
  VariantProps<typeof tabsListVariants> & {
    indicatorClassName?: string
  }) {
  const resolved = variant === 'default' ? 'segmented' : (variant ?? 'segmented')
  const listCtx = React.useMemo(
    () => ({ variant: resolved as 'default' | 'line' | 'segmented', indicatorClassName }),
    [resolved, indicatorClassName],
  )
  return (
    <TabsListCtx.Provider value={listCtx}>
      <TabsPrimitive.List
        data-slot="tabs-list"
        data-variant={resolved}
        className={cn(tabsListVariants({ variant: resolved }), className)}
        {...props}
      />
    </TabsListCtx.Provider>
  )
}

function TabsTrigger({
  className,
  children,
  value,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const tabs = React.useContext(TabsCtx)
  const list = React.useContext(TabsListCtx)
  const enabled = useMotionEnabled()
  const active = tabs != null && tabs.value === value
  const segmented = list.variant !== 'line'
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      value={value}
      className={cn(
        'text-button relative inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors duration-[150ms] focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_var(--border-focus)] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=\'size-\'])]:size-4',
        segmented
          ? 'h-7 rounded-full border-0 px-3 text-ink-secondary hover:bg-fill-hover hover:text-ink data-active:text-ink'
          : 'h-[calc(100%-1px)] rounded-md border border-transparent px-1.5 py-0.5 text-ink-secondary hover:text-ink data-active:text-ink',
        className,
      )}
      {...props}
    >
      {active ? (
        <motion.span
          layoutId={`${tabs.id}-indicator`}
          aria-hidden
          data-slot="tabs-indicator"
          className={cn(
            'pointer-events-none absolute',
            segmented
              ? 'inset-0 rounded-full bg-fill-active shadow-none'
              : 'rounded-full bg-foreground group-data-horizontal/tabs:inset-x-0 group-data-horizontal/tabs:bottom-[-5px] group-data-horizontal/tabs:h-0.5 group-data-vertical/tabs:inset-y-0 group-data-vertical/tabs:-end-1 group-data-vertical/tabs:w-0.5',
            list.indicatorClassName,
          )}
          transition={enabled ? MOTION_SPRING.snappy : { duration: 0 }}
        />
      ) : null}
      <span className="relative z-10 inline-flex items-center gap-1.5">{children}</span>
    </TabsPrimitive.Trigger>
  )
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn('flex-1 text-body-md outline-none', className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
