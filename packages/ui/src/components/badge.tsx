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
 "bg-surface-0/[0.08] text-ink-secondary bg-surface/10 text-ink",
 secondary:
 "bg-surface-0/[0.08] text-ink-secondary bg-surface/10 text-ink",
 neutral:
 "bg-surface-0/[0.08] text-ink-secondary bg-surface/10 text-ink",
 info:
 "bg-tone-info text-tone-info-fg bg-fill-active text-tone-info-fg",
 success:
 "bg-tone-success text-tone-success-fg bg-fill-active text-tone-success-fg",
 warning:
 "bg-tone-warning text-tone-warning-fg bg-fill-active text-tone-warning-fg",
 caution:
 "bg-tone-caution text-tone-caution-fg bg-fill-active text-tone-caution-fg",
 critical:
 "bg-tone-critical text-tone-critical-fg bg-surface-0 text-tone-critical-fg",
 readonly:
 "bg-transparent font-normal text-ink-secondary text-ink-secondary",
 destructive:
 "bg-tone-critical text-tone-critical-fg bg-surface-0 text-tone-critical-fg",
 outline:
 "border-fill-active text-ink-secondary [a]:hover:bg-surface-secondary border-default text-ink",
 /** Ghost outline — e.g. « Pas appelé » */
 ghost:
 "border-transparent bg-transparent font-normal text-ink-secondary text-ink-secondary",
 link: "text-primary underline-offset-4 hover:underline",
 /** Legacy aliases */
 attention:
 "bg-tone-warning text-tone-warning-fg bg-fill-active text-tone-warning-fg",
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