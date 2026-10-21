import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-[13px] leading-5 font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-white hover:bg-[#e24e2a] hover:text-white [&_svg]:text-white [&_svg]:![opacity:1] [&_svg_path]:![fill:none] [&_svg_path]:![stroke:white] [&_svg_circle]:![stroke:white] [&_svg_line]:![stroke:white] [&_svg_polyline]:![stroke:white] [&_svg_rect]:![stroke:white] [a]:hover:bg-primary/80",
        outline:
          "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 aria-expanded:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 dark:hover:text-white dark:aria-expanded:bg-neutral-800 [&_svg]:![opacity:1]",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-600/30 [&_svg]:text-white [&_svg]:![opacity:1]",
        link: "text-primary underline-offset-4 hover:underline",
        toolbar:
          "border-erp-surface-toolbar bg-erp-surface-toolbar text-erp-text-on-toolbar shadow-xs hover:bg-erp-surface-toolbar/90 hover:text-erp-text-on-toolbar [&_svg]:text-erp-text-on-toolbar aria-expanded:bg-erp-surface-toolbar/90 aria-expanded:text-erp-text-on-toolbar",
      },
      size: {
        default:
          "h-8 gap-1.5 px-3 text-[13px] leading-5",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-7 gap-1 px-2 text-sm has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
