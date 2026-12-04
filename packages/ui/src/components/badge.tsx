import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "../cn"

/**
 * Badge §6 / orders Polaris mockup — pill h-20px, radius 8px, padding 0 8px, 12px 550.
 * Prefer StatusPill for lifecycle statuses (always includes an icon/dot).
 * When using Badge directly, pass a leading icon child for a11y.
 */
const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-lg border border-transparent py-0 pe-2 ps-1.5 text-[12px] font-semibold whitespace-nowrap al-status-crossfade focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-2.5!",
  {
    variants: {
      variant: {
        default:
          "bg-[#e3e3e3] text-[#303030] dark:bg-[#3a3a3a] dark:text-[#e3e3e3]",
        secondary:
          "bg-[#f2f2f2] text-[#303030] dark:bg-[#212121] dark:text-[#e3e3e3]",
        destructive:
          "bg-[#fed1d7] text-[#8e0b21] dark:bg-[#6b0a1a] dark:text-[#fed1d7]",
        outline:
          "border-[#dddddd] text-[#303030] [a]:hover:bg-[#f7f7f7] dark:border-white/15 dark:text-[#e3e3e3]",
        /** Ghost outline — e.g. « Pas appelé » */
        ghost:
          "border-transparent bg-transparent text-[#616161] shadow-[0_0_0_1px_#e3e3e3_inset] dark:text-[#a8a8a8] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.12)_inset]",
        link: "text-primary underline-offset-4 hover:underline",
        /** attente — orange */
        attention:
          "bg-[#ffd6a4] text-[#5e4200] dark:bg-[#5e4200] dark:text-[#ffd6a4]",
        /** info / expédiée — cyan */
        info:
          "bg-[#c8f0ff] text-[#00425f] dark:bg-[#00425f] dark:text-[#c8f0ff]",
        success:
          "bg-[#cdfee1] text-[#0c5132] dark:bg-[#0c5132] dark:text-[#cdfee1]",
        warning:
          "bg-[#ffeb78] text-[#4f4700] dark:bg-[#4f4700] dark:text-[#ffeb78]",
        critical:
          "bg-[#fed1d7] text-[#8e0b21] dark:bg-[#6b0a1a] dark:text-[#fed1d7]",
        neutral:
          "bg-[#e3e3e3] text-[#303030] dark:bg-[#3a3a3a] dark:text-[#e3e3e3]",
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
