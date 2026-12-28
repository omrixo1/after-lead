import * as React from "react"
import { Dialog as SheetPrimitive } from "radix-ui"
import { XIcon } from "lucide-react"

import { cn } from "../cn"
import { Z_LAYER } from "../z-layers"
import { Button } from "../components/button"
import { deferEscapeIfFloatingOpen } from "../floating-layer"
import { useIsRtl } from "../motion/motion-env"
import { useSwipeToClose } from "./use-swipe-to-close"

type SheetSide = "top" | "right" | "bottom" | "left"

const SheetCloseCtx = React.createContext<(() => void) | null>(null)

/**
 * Panneau latéral partagé : glisse depuis son bord avec fondu du fond,
 * fermeture inverse, glisser-pour-fermer au toucher. En arabe (RTL), les
 * côtés gauche/droite sont inversés pour suivre le sens de lecture.
 */
function Sheet({
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Root>) {
  const [innerOpen, setInnerOpen] = React.useState(defaultOpen ?? false)
  const controlled = open !== undefined
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!controlled) setInnerOpen(next)
      onOpenChange?.(next)
    },
    [controlled, onOpenChange],
  )
  const close = React.useCallback(() => setOpen(false), [setOpen])
  return (
    <SheetCloseCtx.Provider value={close}>
      <SheetPrimitive.Root
        data-slot="sheet"
        open={controlled ? open : innerOpen}
        onOpenChange={setOpen}
        {...props}
      />
    </SheetCloseCtx.Provider>
  )
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      data-al-backdrop=""
      className={cn(
        "fixed inset-0 bg-[#00000080]",
        Z_LAYER.drawer,
        className
      )}
      {...props}
    />
  )
}

/**
 * Plain (non data-variant) classes so a consumer's `w-full` / `sm:max-w-[480px]` replaces the default
 * through tailwind-merge instead of losing to a higher-specificity `data-[side=…]:` rule.
 */
/** Side panel default width 480px (shared modal header/footer). */
const SIDE_CLASSES: Record<SheetSide, string> = {
  right: "inset-y-0 right-0 h-full w-full border-l border-neutral-200 bg-white dark:border-[#2a2a30] dark:bg-[#18181b] sm:max-w-[480px]",
  left: "inset-y-0 left-0 h-full w-full border-r border-neutral-200 bg-white dark:border-[#2a2a30] dark:bg-[#18181b] sm:max-w-[480px]",
  top: "inset-x-0 top-0 h-auto border-b",
  bottom: "inset-x-0 bottom-0 h-auto border-t",
}

function physicalSide(side: SheetSide, rtl: boolean): SheetSide {
  if (!rtl) return side
  if (side === "left") return "right"
  if (side === "right") return "left"
  return side
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  overlayClassName,
  ref: externalRef,
  onEscapeKeyDown,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: SheetSide
  showCloseButton?: boolean
  /** Extra classes for the dimmed backdrop (e.g. nav drawer `bg-black/40`). */
  overlayClassName?: string
}) {
  const rtl = useIsRtl()
  const placed = physicalSide(side, rtl)
  const close = React.useContext(SheetCloseCtx)
  const [node, setNode] = React.useState<HTMLDivElement | null>(null)
  useSwipeToClose(node, placed, close)
  const setRefs = React.useCallback(
    (el: HTMLDivElement | null) => {
      setNode(el)
      if (typeof externalRef === "function") externalRef(el)
      else if (externalRef) externalRef.current = el
    },
    [externalRef],
  )

  return (
    <SheetPortal>
      <SheetOverlay className={overlayClassName} />
      <SheetPrimitive.Content
        ref={setRefs}
        data-slot="sheet-content"
        data-side={placed}
        data-al-sheet=""
        className={cn(
          Z_LAYER.drawer,
          "fixed flex flex-col gap-0 bg-clip-padding text-sm text-neutral-900 shadow-lg outline-none dark:text-neutral-100",
          SIDE_CLASSES[placed],
          className
        )}
        onEscapeKeyDown={(event) => {
          if (deferEscapeIfFloatingOpen(event)) return
          onEscapeKeyDown?.(event)
        }}
        {...props}
      >
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close data-slot="sheet-close" asChild>
            <Button
              variant="ghost"
              className="absolute top-3 end-3 z-10"
              size="icon-sm"
            >
              <XIcon />
              <span className="sr-only">Close</span>
            </Button>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-0.5 p-4", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn(
        "mt-auto flex h-auto min-h-12 shrink-0 flex-wrap items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50/80 px-5 py-3 dark:border-[#222227] dark:bg-[#151518]",
        className,
      )}
      {...props}
    />
  )
}

/** Alias drawer — même primitive que SheetFooter. */
const DrawerFooter = SheetFooter

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        "font-heading text-base font-medium text-foreground",
        className
      )}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  DrawerFooter,
  SheetTitle,
  SheetDescription,
}
