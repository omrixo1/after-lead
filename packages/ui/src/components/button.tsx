import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Check, Loader2 } from "lucide-react"
import { Slot } from "radix-ui"

import { cn } from "../cn"

/**
 * Bouton universel After Lead — le seul bouton autorisé dans les apps.
 *
 * Primary md (défaut toolbars/headers) : 32px. sm 28px (rows/cards).
 * lg 40px : auth, POS, file de confirmation uniquement.
 */
const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding font-medium whitespace-nowrap transition-[transform,background-color,color,border-color,box-shadow] duration-150 ease-[cubic-bezier(0.2,0,0,1)] outline-none select-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-blue-400 dark:focus-visible:ring-offset-neutral-950 active:not-aria-[haspopup]:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "border-transparent bg-neutral-900 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.12)] hover:bg-neutral-800 hover:shadow-[0_2px_6px_rgba(0,0,0,0.14)] dark:bg-neutral-50 dark:text-neutral-900 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_1px_2px_rgba(0,0,0,0.2)] dark:hover:bg-white dark:hover:shadow-[0_2px_6px_rgba(0,0,0,0.28)] [&_svg]:text-current [&_svg]:![opacity:1]",
        secondary:
          "border-neutral-200 bg-white text-neutral-800 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:bg-neutral-50 hover:text-neutral-900 aria-expanded:bg-neutral-50 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800 dark:aria-expanded:bg-neutral-800 [&_svg]:![opacity:1]",
        ghost:
          "hover:bg-neutral-100 hover:text-neutral-900 aria-expanded:bg-neutral-100 dark:hover:bg-white/10 dark:hover:text-neutral-50 dark:aria-expanded:bg-white/10",
        subtle:
          "bg-neutral-100 text-neutral-800 hover:bg-neutral-200 dark:bg-white/10 dark:text-neutral-100 dark:hover:bg-white/15 [&_svg]:![opacity:1]",
        destructive:
          "bg-red-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.12)] hover:bg-red-700 hover:shadow-[0_2px_6px_rgba(0,0,0,0.14)] focus-visible:ring-red-600/40 [&_svg]:text-white [&_svg]:![opacity:1]",
        link: "text-primary underline-offset-4 hover:underline",
        toolbar:
          "border-erp-surface-toolbar bg-erp-surface-toolbar text-erp-text-on-toolbar shadow-xs hover:bg-erp-surface-toolbar/90 hover:text-erp-text-on-toolbar [&_svg]:text-erp-text-on-toolbar aria-expanded:bg-erp-surface-toolbar/90 aria-expanded:text-erp-text-on-toolbar",
      },
      size: {
        /** 28px — rows, lot headers, cards */
        sm: "h-7 gap-1.5 px-2.5 text-[12px] leading-4 [&_svg:not([class*='size-'])]:size-3.5",
        /** 32px — toolbars / headers (défaut) */
        md: "h-8 gap-1.5 px-3 text-[13px] leading-4 [&_svg:not([class*='size-'])]:size-3.5",
        /** 40px — auth, POS, file confirmation */
        lg: "h-10 gap-2 px-4 text-[13px] leading-5 [&_svg:not([class*='size-'])]:size-4",
        /** Legacy alias — mappe vers lg pour file d’appels / scan */
        xl: "h-10 gap-2 px-4 text-[14px] leading-5 [&_svg:not([class*='size-'])]:size-4",
        /** Icon 32×32 */
        icon: "size-8 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-10 [&_svg:not([class*='size-'])]:size-4",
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

/** Position du spinner/check à la place de l’icône de tête (padding de chaque taille). */
const INDICATOR_START = { sm: "start-2.5", md: "start-3", lg: "start-4", xl: "start-4" } as const

export type ButtonProps = React.ComponentProps<"button"> &
  Omit<VariantProps<typeof buttonVariants>, "variant" | "size"> & {
    variant?: VariantProps<typeof buttonVariants>["variant"] | ButtonVariantAlias
    size?: VariantProps<typeof buttonVariants>["size"] | ButtonSizeAlias
    asChild?: boolean
    /** Chargement : le spinner remplace l’icône, le libellé reste, largeur figée. */
    loading?: boolean
    /** Feedback court après action (check 1 s ou shake erreur). */
    feedback?: "success" | "error" | null
    /** Raison affichée en infobulle quand le bouton est désactivé. */
    disabledReason?: string
  }

function Button({
  className,
  variant = "primary",
  size = "md",
  asChild = false,
  loading = false,
  feedback = null,
  disabled,
  disabledReason,
  children,
  style,
  ...props
}: ButtonProps) {
  const ref = React.useRef<HTMLButtonElement | null>(null)
  const [frozenWidth, setFrozenWidth] = React.useState<number | null>(null)
  const busy = loading || feedback === "success"

  // Largeur figée pendant le chargement : aucun saut de mise en page.
  React.useLayoutEffect(() => {
    if ((loading || feedback) && ref.current && frozenWidth == null) {
      setFrozenWidth(ref.current.offsetWidth)
    } else if (!loading && !feedback && frozenWidth != null) {
      setFrozenWidth(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, feedback])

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
  const isDisabled = disabled || busy
  const firstChild = React.Children.toArray(children)[0]
  const leadingIcon = React.isValidElement(firstChild) && typeof firstChild.type !== "string"
  const indicator = loading ? (
    <Loader2 className="size-3.5 shrink-0 animate-spin" />
  ) : feedback === "success" ? (
    <Check className="size-3.5 shrink-0" />
  ) : null
  const sharedClassName = cn(
    buttonVariants({ variant: resolvedVariant, size: resolvedSize, className }),
    (loading || feedback === "success") && !asChild && leadingIcon && "[&>svg:first-of-type]:opacity-0",
    feedback === "error" && "al-shake",
  )
  const sharedStyle =
    frozenWidth != null
      ? { ...style, width: frozenWidth, minWidth: frozenWidth }
      : style

  // asChild : Slot exige exactement un enfant élément — aucun frère (null/false/spinner).
  const button = asChild ? (
    <Comp
      data-slot="button"
      data-variant={resolvedVariant}
      data-size={resolvedSize}
      className={sharedClassName}
      style={sharedStyle}
      {...props}
    >
      {children}
    </Comp>
  ) : (
    <Comp
      ref={ref}
      data-slot="button"
      data-variant={resolvedVariant}
      data-size={resolvedSize}
      data-loading={loading || undefined}
      data-feedback={feedback || undefined}
      aria-busy={busy || undefined}
      disabled={isDisabled}
      className={sharedClassName}
      style={sharedStyle}
      {...props}
    >
      {indicator ? (
        <span
          key={loading ? "loading" : "success"}
          aria-hidden
          data-al-indicator=""
          className={cn(
            "al-icon-swap absolute inline-flex",
            leadingIcon && resolvedSize && resolvedSize in INDICATOR_START
              ? INDICATOR_START[resolvedSize as keyof typeof INDICATOR_START]
              : "inset-0 items-center justify-center",
          )}
        >
          {indicator}
        </span>
      ) : null}
      {indicator && !leadingIcon ? (
        <span className="inline-flex items-center gap-[inherit] opacity-0">{children}</span>
      ) : (
        children
      )}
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
 * Bouton icône seule : 32×32 ghost par défaut, `label` obligatoire.
 */
function IconButton({
  icon,
  label,
  size = "icon",
  variant = "ghost",
  ...props
}: Omit<ButtonProps, "children" | "size"> & {
  icon: React.ReactNode
  label: string
  size?: "icon" | "icon-sm" | "icon-lg"
}) {
  return (
    <Button size={size} variant={variant} aria-label={label} title={label} {...props}>
      {icon}
    </Button>
  )
}

/** Pastille raccourci clavier dans un bouton (⌘K) — 11px, h-18px. */
function ButtonKbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "ms-1 inline-flex h-[18px] items-center rounded px-1 text-[11px] font-normal leading-none text-neutral-400 dark:text-neutral-500",
        className,
      )}
    >
      {children}
    </kbd>
  )
}

export { Button, IconButton, ButtonKbd, buttonVariants }
