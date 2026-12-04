import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "../cn"

/**
 * Badge §6 — pill h-20px, radius 8px, padding 0 8px, 12px 550.
 * Prefer StatusPill for lifecycle statuses (always includes an icon/dot).
 * When using Badge directly, pass a leading icon child for a11y.
 */
const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-lg border border-transparent px-2 py-0 text-[12px] font-semibold whitespace-nowrap al-status-crossfade focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default:
          "bg-[#e3e3e3] text-[#303030] dark:bg-[#3a3a3a] dark:text-[#f1f1f1]",
        secondary:
          "bg-[#f2f2f2] text-[#303030] dark:bg-[#212121] dark:text-[#f1f1f1]",
        destructive:
          "bg-[#fed1d7] text-[#8e0b21]",
        outline:
          "border-[#dddddd] text-[#303030] [a]:hover:bg-[#f7f7f7]",
        ghost:
          "hover:bg-[#f2f2f2] hover:text-[#303030] dark:hover:bg-white/10",
        link: "text-primary underline-offset-4 hover:underline",
        attention: "bg-[#ffd6a4] text-[#5e4200]",
        info: "bg-[#a8e8f9] text-[#00425f]",
        success: "bg-[#cdfee1] text-[#0c5132]",
        warning: "bg-[#ffeb78] text-[#4f4700]",
        critical: "bg-[#fed1d7] text-[#8e0b21]",
        neutral: "bg-[#e3e3e3] text-[#303030] dark:bg-[#3a3a3a] dark:text-[#f1f1f1]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
