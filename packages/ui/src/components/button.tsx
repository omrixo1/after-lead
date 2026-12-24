import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Check, Loader2 } from "lucide-react"
import { Slot } from "radix-ui"

import { cn } from "../cn"
import { Tooltip, TooltipContent, TooltipTrigger } from "../primitives/tooltip"

/**
 * Bouton universel After Lead — Shopify admin 2026 (style-spec §3).
 *
 * Default size sm = 28px pill. lg 40px : auth, POS, file de confirmation.
 */
const buttonVariants = cva(
  "group/button motion-press text-button relative inline-flex shrink-0 items-center justify-center rounded-full border border-transparent bg-clip-padding whitespace-nowrap outline-none select-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-0 disabled:pointer-events-none aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "border-transparent text-[var(--btn-primary-fg,#fff)] shadow-[var(--btn-primary-shadow)] [background:var(--btn-primary-highlight),var(--btn-primary-bg,#101010)] hover:[background:var(--btn-primary-highlight),var(--btn-primary-bg-hover,#0a0a0a)] active:text-[var(--btn-primary-fg-active,#ddd)] disabled:bg-surface-secondary disabled:text-content-secondary disabled:opacity-100 disabled:shadow-none disabled:[background-image:none] focus-visible:ring-[var(--ring)] focus-visible:ring-offset-0 [&_svg]:text-current [&_svg]:![opacity:1]",
        brand:
          "border-transparent text-white shadow-[var(--btn-primary-shadow)] [background:var(--btn-primary-highlight),var(--btn-brand-bg)] hover:[background:var(--btn-primary-highlight),color-mix(in_srgb,var(--btn-brand-bg)_90%,#000)] active:text-[var(--btn-primary-fg-active,#ddd)] disabled:bg-surface-secondary disabled:text-content-secondary disabled:opacity-100 disabled:shadow-none disabled:[background-image:none] [&_svg]:text-current [&_svg]:![opacity:1]",
        secondary:
          "border-transparent bg-[var(--btn-secondary-bg)] text-foreground shadow-[var(--btn-secondary-shadow)] hover:bg-[var(--btn-secondary-bg-hover)] hover:shadow-none active:bg-[var(--btn-secondary-bg-active)] active:shadow-none aria-expanded:bg-[var(--btn-secondary-bg-active)] aria-expanded:shadow-none disabled:opacity-40 dark:bg-[var(--btn-secondary-bg)] [&_svg]:![opacity:1]",
        ghost:
          "bg-transparent text-foreground hover:bg-[var(--btn-tertiary-hover)] active:bg-[var(--btn-tertiary-active)] aria-expanded:bg-[var(--btn-tertiary-active)] [&_svg]:text-[var(--btn-icon-fg)] active:[&_svg]:text-[var(--btn-icon-fg-active)] [&_svg]:![opacity:1]",
        /** Alias of tertiary/ghost for segmented pills & quiet actions */
        subtle:
          "bg-transparent text-foreground hover:bg-[var(--btn-tertiary-hover)] active:bg-[var(--btn-tertiary-active)] [&_svg]:![opacity:1]",
        tertiary:
          "bg-transparent text-foreground hover:bg-[var(--btn-tertiary-hover)] active:bg-[var(--btn-tertiary-active)] aria-expanded:bg-[var(--btn-tertiary-active)] [&_svg]:text-[var(--btn-icon-fg)] active:[&_svg]:text-[var(--btn-icon-fg-active)] [&_svg]:![opacity:1]",
        destructive:
          "bg-red-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.12)] hover:bg-red-700 hover:shadow-[0_2px_6px_rgba(0,0,0,0.14)] focus-visible:ring-red-600/40 disabled:opacity-40 [&_svg]:text-white [&_svg]:![opacity:1]",
        link: "text-primary underline-offset-4 hover:underline",
        toolbar:
          "border-erp-surface-toolbar bg-erp-surface-toolbar text-erp-text-on-toolbar shadow-xs hover:bg-erp-surface-toolbar/90 hover:text-erp-text-on-toolbar [&_svg]:text-erp-text-on-toolbar aria-expanded:bg-erp-surface-toolbar/90 aria-expanded:text-erp-text-on-toolbar",
      },
      size: {
        /** 28px — default control (§3) */
        sm: "h-7 gap-1.5 px-3 [&_svg:not([class*='size-'])]:size-3.5",
        /** 28px alias kept for toolbars that still request md */
        md: "h-7 gap-1.5 px-3 [&_svg:not([class*='size-'])]:size-3.5",
        /** 40px — auth, POS, file confirmation */
        lg: "text-body-md h-10 gap-2 rounded-full px-4 [&_svg:not([class*='size-'])]:size-4",
        /** Legacy alias — mappe vers lg pour file d’appels / scan */
        xl: "text-body-lg h-10 gap-2 rounded-full px-4 [&_svg:not([class*='size-'])]:size-4",
        /** Icon 28×28 pill (§3) */
        icon: "size-7 rounded-full [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-7 rounded-full [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-10 rounded-full [&_svg:not([class*='size-'])]:size-4",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "sm",
    },
  },
)

/** Anciens noms conservés pour compatibilité des appels existants. */
type ButtonSizeAlias = "default" | "xs" | "icon-xs"
const SIZE_ALIASES: Record<ButtonSizeAlias, "sm" | "md" | "icon-sm"> = {
  default: "sm",
  xs: "sm",
  "icon-xs": "icon-sm",
}
type ButtonVariantAlias = "default" | "outline"
const VARIANT_ALIASES: Record<ButtonVariantAlias, "primary" | "secondary" | "tertiary"> = {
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
  size = "sm",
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
  const solidIcon =
    resolvedVariant === "primary" || resolvedVariant === "brand" || resolvedVariant === "destructive"
      ? "icon-on-solid"
      : undefined
  const indicator = loading ? (
    <Loader2 className={cn("size-3.5 shrink-0 animate-spin", solidIcon)} />
  ) : feedback === "success" ? (
    <Check className={cn("size-3.5 shrink-0", solidIcon)} />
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
      {leadingIcon && indicator ? (
        <span
          key={loading ? "loading" : "success"}
          aria-hidden
          data-al-indicator=""
          className={cn(
            "al-icon-swap absolute inline-flex",
            resolvedSize && resolvedSize in INDICATOR_START
              ? INDICATOR_START[resolvedSize as keyof typeof INDICATOR_START]
              : "start-2.5",
          )}
        >
          {indicator}
        </span>
      ) : null}
      {/* No leading icon: spinner sits inline so the label stays readable (« Ouverture… » + spin). */}
      {!leadingIcon && indicator ? (
        <span aria-hidden data-al-indicator="" className="inline-flex shrink-0">
          {indicator}
        </span>
      ) : null}
      {children}
    </Comp>
  )

  // Disabled buttons ignore pointer events — wrap so hover/focus still show the reason.
  if (isDisabled && disabledReason && !asChild) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span title={disabledReason} className="inline-flex cursor-not-allowed">
            {button}
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6} className="max-w-xs">
          {disabledReason}
        </TooltipContent>
      </Tooltip>
    )
  }
  return button
}

/**
 * Bouton icône seule : 28×28 ghost par défaut, `label` obligatoire.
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
        "ms-1 inline-flex h-[18px] items-center rounded px-1 text-body-xs font-normal leading-none text-neutral-400 dark:text-neutral-500",
        className,
      )}
    >
      {children}
    </kbd>
  )
}

/**
 * Quiet text action (« Voir tout », « Modifier », « Jours précédents »).
 * Same hover/press tokens as Button via motion-press.
 */
function LinkButton({
  className,
  size = "sm",
  ...props
}: Omit<ButtonProps, "variant">) {
  return (
    <Button
      variant="link"
      size={size}
      className={cn("h-auto px-0 underline-offset-4", className)}
      {...props}
    />
  )
}

/**
 * Filter / status chip (Stock filters, « Plus », tab pills).
 * Soft secondary surface + shared press.
 */
function Chip({
  className,
  selected,
  ...props
}: ButtonProps & { selected?: boolean }) {
  return (
    <Button
      variant={selected ? "secondary" : "ghost"}
      size="sm"
      aria-pressed={selected}
      className={cn(
        "h-7 rounded-lg px-2.5 font-normal",
        selected && "shadow-none",
        className,
      )}
      {...props}
    />
  )
}

/** Alias — same chip used as a filter toggle. */
const FilterChip = Chip

export { Button, IconButton, ButtonKbd, LinkButton, Chip, FilterChip, buttonVariants }