import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "../cn"

/**
 * Badge §4 (Shopify admin 2026): h-20px, radius 8px, 12px/18px 500.
 * Prefer StatusPill for lifecycle statuses (always includes an icon/dot).
 */
const badgeVariants = cva(
  "group/badge text-badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-lg border border-transparent py-px pe-1.5 ps-1.5 whitespace-nowrap al-status-crossfade focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-[>svg:first-child]:ps-1 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-4!",
  {
    variants: {
      variant: {
        default:
          "bg-black/[0.08] text-[#4a4a4a] dark:bg-white/10 dark:text-[#d4d4d4]",
        secondary:
          "bg-black/[0.08] text-[#4a4a4a] dark:bg-white/10 dark:text-[#d4d4d4]",
        neutral:
          "bg-black/[0.08] text-[#4a4a4a] dark:bg-white/10 dark:text-[#d4d4d4]",
        info:
          "bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]",
        success:
          "bg-[#b3f782] text-[#214b03] dark:bg-[#24470b] dark:text-[#b3f782]",
        warning:
          "bg-[#ffbf80] text-[#6f2e01] dark:bg-[#5c2d08] dark:text-[#ffbf80]",
        caution:
          "bg-[#ffe45c] text-[#574100] dark:bg-[#4d3d00] dark:text-[#ffe45c]",
        /** ai / violet — e.g. « Hésitant » */
        ai:
          "bg-[#e7dcff] text-[#3b1a8f] dark:bg-[#33206b] dark:text-[#d8c8ff]",
        critical:
          "bg-[#ffd0cc] text-[#7e100c] dark:bg-[#5c1512] dark:text-[#ffd0cc]",
        readonly:
          "bg-transparent font-normal text-[#4a4a4a] dark:text-[#a3a3a3]",
        destructive:
          "bg-[#ffd0cc] text-[#7e100c] dark:bg-[#5c1512] dark:text-[#ffd0cc]",
        outline:
          "border-[#dddddd] text-[#4a4a4a] [a]:hover:bg-[#f7f7f7] dark:border-white/15 dark:text-[#d4d4d4]",
        /** Ghost outline — e.g. « Pas appelé » */
        ghost:
          "border-transparent bg-transparent font-normal text-[#4a4a4a] dark:text-[#a3a3a3]",
        link: "text-primary underline-offset-4 hover:underline",
        /** Legacy aliases */
        attention:
          "bg-[#ffbf80] text-[#6f2e01] dark:bg-[#5c2d08] dark:text-[#ffbf80]",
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