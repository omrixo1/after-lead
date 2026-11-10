import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { motion } from "motion/react"
import { Tabs as TabsPrimitive } from "radix-ui"

import { cn } from "../cn"
import { useMotionEnabled } from "../motion/motion-env"
import { MOTION_SPRING } from "../motion/tokens"

const TabsCtx = React.createContext<{ value: string; id: string } | null>(null)
const TabsListCtx = React.createContext<{
  variant: "default" | "line"
  indicatorClassName?: string
}>({ variant: "default" })

/**
 * Onglets partagés : l’indicateur (pastille ou soulignement) glisse d’un
 * onglet à l’autre (layoutId, ressort snappy) et le contenu arrive en fondu.
 */
function Tabs({
  className,
  orientation = "horizontal",
  value,
  defaultValue,
  onValueChange,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  const id = React.useId()
  const [innerValue, setInnerValue] = React.useState(defaultValue ?? "")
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
        className={cn(
          "group/tabs flex gap-2 data-horizontal:flex-col",
          className
        )}
        {...props}
      />
    </TabsCtx.Provider>
  )
}

const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit items-center justify-center rounded-lg p-[3px] text-muted-foreground group-data-horizontal/tabs:h-8 group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col data-[variant=line]:rounded-none",
  {
    variants: {
      variant: {
        default: "bg-muted",
        line: "gap-1 bg-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function TabsList({
  className,
  variant = "default",
  indicatorClassName,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> &
  VariantProps<typeof tabsListVariants> & {
    /** Classes de l’indicateur glissant (couleur, position du soulignement). */
    indicatorClassName?: string
  }) {
  const listCtx = React.useMemo(
    () => ({ variant: variant ?? "default", indicatorClassName }),
    [variant, indicatorClassName],
  )
  return (
    <TabsListCtx.Provider value={listCtx}>
      <TabsPrimitive.List
        data-slot="tabs-list"
        data-variant={variant}
        className={cn(tabsListVariants({ variant }), className)}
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
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      value={value}
      className={cn(
        "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-foreground/60 transition-colors duration-[120ms] group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pe-1 has-data-[icon=inline-start]:ps-1 dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "data-active:text-foreground dark:data-active:text-foreground",
        className
      )}
      {...props}
    >
      {active ? (
        <motion.span
          layoutId={`${tabs.id}-indicator`}
          aria-hidden
          data-slot="tabs-indicator"
          className={cn(
            "pointer-events-none absolute",
            list.variant === "line"
              ? "rounded-full bg-foreground group-data-horizontal/tabs:inset-x-0 group-data-horizontal/tabs:bottom-[-5px] group-data-horizontal/tabs:h-0.5 group-data-vertical/tabs:inset-y-0 group-data-vertical/tabs:-end-1 group-data-vertical/tabs:w-0.5"
              : "inset-0 rounded-md bg-background shadow-sm dark:border dark:border-input dark:bg-input/30",
            list.indicatorClassName,
          )}
          transition={enabled ? MOTION_SPRING.snappy : { duration: 0 }}
        />
      ) : null}
      <span className="relative z-10 inline-flex items-center gap-1.5">{children}</span>
    </TabsPrimitive.Trigger>
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("flex-1 text-sm outline-none", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
