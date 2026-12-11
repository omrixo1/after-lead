import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "../cn"

/**
 * Badge §4 (Shopify admin 2026): h-20px, radius 8px, 12/16 500.
 * Prefer StatusPill for lifecycle statuses (progress icon + soft tones).
 */
const badgeVariants = cva(
  "group/badge text-badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-lg border border-transparent py-0.5 pe-2 ps-1.5 whitespace-nowrap al-status-crossfade focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-[>svg:first-child]:ps-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3.5!",
  {
    variants: {
      variant: {
        default:
          "bg-black/[0.08] text-[#303030] dark:bg-white/10 dark:text-[#e3e3e3]",
        secondary:
          "bg-black/[0.08] text-[#303030] dark:bg-white/10 dark:text-[#e3e3e3]",
        neutral:
          "bg-black/[0.08] text-[#303030] dark:bg-white/10 dark:text-[#e3e3e3]",
        info:
          "bg-[#a4e8f2] text-[#00527c] dark:bg-[rgba(140,225,248,0.18)] dark:text-[#8ce1f8]",
        success:
          "bg-[#cdfee1] text-[#0c5132] dark:bg-[rgba(179,247,130,0.16)] dark:text-[#b3f782]",
        warning:
          "bg-[#ffd6a4] text-[#5e2c00] dark:bg-[rgba(255,191,128,0.18)] dark:text-[#ffbf80]",
        caution:
          "bg-[#ffeb78] text-[#4f4700] dark:bg-[rgba(255,228,92,0.18)] dark:text-[#ffe45c]",
        /** ai / violet — e.g. « Hésitant » */
        ai:
          "bg-[#e7dcff] text-[#3b1a8f] dark:bg-[#33206b] dark:text-[#d8c8ff]",
        critical:
          "bg-[#fedad9] text-[#8e0b21] dark:bg-[rgba(255,208,204,0.16)] dark:text-[#ffd0cc]",
        readonly:
          "bg-transparent font-normal text-content-secondary",
        destructive:
          "bg-[#fedad9] text-[#8e0b21] dark:bg-[rgba(255,208,204,0.16)] dark:text-[#ffd0cc]",
        outline:
          "border-[#dddddd] text-[#303030] [a]:hover:bg-[#f7f7f7] dark:border-white/15 dark:text-[#e3e3e3]",
        /** Ghost outline — e.g. « Pas appelé » */
        ghost:
          "border-transparent bg-transparent font-normal text-content-secondary",
        link: "text-primary underline-offset-4 hover:underline",
        /** Legacy aliases */
        attention:
          "bg-[#ffd6a4] text-[#5e2c00] dark:bg-[rgba(255,191,128,0.18)] dark:text-[#ffbf80]",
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
