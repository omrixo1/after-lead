import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Loader2 } from "lucide-react"
import { Slot } from "radix-ui"

import { cn } from "../cn"

/**
 * Bouton universel After Lead — le seul bouton autorisé dans les apps.
 *
 * Variantes : primary (accent, un seul par zone), secondary (contour),
 * ghost (sans bordure), subtle (teinté), destructive (rouge, toujours en
 * dernier avec confirmation), link. Tailles : sm 32, md 36 (défaut),
 * lg 44, xl 56 (file d’appels / scan uniquement). Même rayon, même graisse,
 * icônes 16/18 px en blanc sur les boutons accentués.
 */
const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding font-medium whitespace-nowrap transition-[transform,background-color,color,border-color,box-shadow] duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-white hover:bg-[#e24e2a] hover:text-white [&_svg]:text-white [&_svg]:![opacity:1] [&_svg_path]:![fill:none] [&_svg_path]:![stroke:white] [&_svg_circle]:![stroke:white] [&_svg_line]:![stroke:white] [&_svg_polyline]:![stroke:white] [&_svg_rect]:![stroke:white] [a]:hover:bg-primary/80",
        secondary:
          "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 aria-expanded:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 dark:hover:text-white dark:aria-expanded:bg-neutral-800 [&_svg]:![opacity:1]",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        subtle:
          "bg-neutral-100 text-neutral-800 hover:bg-neutral-200 dark:bg-white/10 dark:text-neutral-100 dark:hover:bg-white/15 [&_svg]:![opacity:1]",
        destructive:
          "bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-600/30 [&_svg]:text-white [&_svg]:![opacity:1]",
        link: "text-primary underline-offset-4 hover:underline",
        toolbar:
          "border-erp-surface-toolbar bg-erp-surface-toolbar text-erp-text-on-toolbar shadow-xs hover:bg-erp-surface-toolbar/90 hover:text-erp-text-on-toolbar [&_svg]:text-erp-text-on-toolbar aria-expanded:bg-erp-surface-toolbar/90 aria-expanded:text-erp-text-on-toolbar",
      },
      size: {
        sm: "h-8 gap-1.5 px-2.5 text-[13px] leading-5 [&_svg:not([class*='size-'])]:size-3.5",
        md: "h-9 gap-2 px-3.5 text-[13px] leading-5 [&_svg:not([class*='size-'])]:size-4",
        lg: "h-11 gap-2 px-4 text-sm leading-5 [&_svg:not([class*='size-'])]:size-[18px]",
        xl: "h-14 gap-2 px-5 text-[15px] leading-6 [&_svg:not([class*='size-'])]:size-[18px]",
        icon: "size-9 [&_svg:not([class*='size-'])]:size-4",
        "icon-sm": "size-8 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-11 [&_svg:not([class*='size-'])]:size-[18px]",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
)

/** Anciens noms conservés pour compatibilité des appels existants. */
type ButtonSizeAlias = "default" | "xs" | "icon-xs"
const SIZE_ALIASES: Record<ButtonSizeAlias, "sm" | "md" | "icon-sm"> = {
  default: "md",
  xs: "sm",
  "icon-xs": "icon-sm",
}
type ButtonVariantAlias = "default" | "outline"
const VARIANT_ALIASES: Record<ButtonVariantAlias, "primary" | "secondary"> = {
  default: "primary",
  outline: "secondary",
}

export type ButtonProps = React.ComponentProps<"button"> &
  Omit<VariantProps<typeof buttonVariants>, "variant" | "size"> & {
    variant?: VariantProps<typeof buttonVariants>["variant"] | ButtonVariantAlias
    size?: VariantProps<typeof buttonVariants>["size"] | ButtonSizeAlias
    asChild?: boolean
    /** Chargement : le spinner remplace l’icône, le libellé reste, largeur figée. */
    loading?: boolean
    /** Raison affichée en infobulle quand le bouton est désactivé. */
    disabledReason?: string
  }

function Button({
  className,
  variant = "primary",
  size = "md",
  asChild = false,
  loading = false,
  disabled,
  disabledReason,
  children,
  style,
  ...props
}: ButtonProps) {
  const ref = React.useRef<HTMLButtonElement | null>(null)
  const [frozenWidth, setFrozenWidth] = React.useState<number | null>(null)

  // Largeur figée pendant le chargement : aucun saut de mise en page.
  React.useLayoutEffect(() => {
    if (loading && ref.current && frozenWidth == null) {
      setFrozenWidth(ref.current.offsetWidth)
    } else if (!loading && frozenWidth != null) {
      setFrozenWidth(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])

  type CanonicalVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>
  type CanonicalSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>
  const resolvedVariant = (
    variant && variant in VARIANT_ALIASES
      ? VARIANT_ALIASES[variant as ButtonVariantAlias]
      : variant
  ) as CanonicalVariant | null | undefined
  const resolvedSize = (
    size && size in SIZE_ALIASES ? SIZE_ALIASES[size as ButtonSizeAlias] : size
  ) as CanonicalSize | null | undefined

  const Comp = asChild ? Slot.Root : "button"
  const isDisabled = disabled || loading

  const button = (
    <Comp
      ref={asChild ? undefined : ref}
      data-slot="button"
      data-variant={resolvedVariant}
      data-size={resolvedSize}
      data-loading={loading || undefined}
      aria-busy={loading || undefined}
      disabled={asChild ? undefined : isDisabled}
      className={cn(
        buttonVariants({ variant: resolvedVariant, size: resolvedSize, className }),
        loading && "[&>svg:first-of-type]:opacity-0",
      )}
      style={
        frozenWidth != null
          ? { ...style, width: frozenWidth, minWidth: frozenWidth }
          : style
      }
      {...props}
    >
      {loading && !asChild ? (
        <Loader2
          aria-hidden
          className="absolute start-3 size-4 shrink-0 animate-spin"
        />
      ) : null}
      {children}
    </Comp>
  )

  // Un bouton désactivé ne reçoit plus d’événements : l’infobulle de raison
  // est portée par l’enveloppe.
  if (isDisabled && disabledReason && !asChild) {
    return (
      <span title={disabledReason} className="inline-flex cursor-not-allowed">
        {button}
      </span>
    )
  }
  return button
}

/**
 * Bouton icône seule : carré, `label` obligatoire (accessible + infobulle).
 * Pour une infobulle riche, envelopper dans le Tooltip de l’app hôte.
 */
function IconButton({
  icon,
  label,
  size = "icon",
  ...props
}: Omit<ButtonProps, "children" | "size"> & {
  icon: React.ReactNode
  label: string
  size?: "icon" | "icon-sm" | "icon-lg"
}) {
  return (
    <Button size={size} aria-label={label} title={label} {...props}>
      {icon}
    </Button>
  )
}

export { Button, IconButton, buttonVariants }
