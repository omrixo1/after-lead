/**
 * Charte visuelle AfterLead : orange marque, surfaces navy/noir, succès vert.
 */

export const academyShell =
  'academy-shell min-h-svh font-sans text-[var(--brand-black)] antialiased dark:text-[var(--brand-white)]'

/** Nom produit (sidebar) */
export const erpAppBrandNameClass =
  'truncate font-brand text-xl font-medium leading-none tracking-tight text-[var(--brand-black)] dark:text-[var(--brand-white)]'

/** Bandeau chrome (sidebar marque + topbar) — hauteur et padding alignés */
export const erpShellChromeHeaderRowClass =
  'flex shrink-0 min-h-[52px] min-w-0 items-center gap-2 border-b border-slate-200/80 py-2 pl-2 pr-3 backdrop-blur dark:border-border/70 sm:pl-3 md:gap-3 md:px-5'

/** Sticky collé en haut du conteneur scroll (ex. `main`, déjà sous la topbar 52px) */
export const erpMainScrollStickyTopClass = 'top-0'

/** Offset sticky depuis le viewport (uniquement si le scroll est sur `body`, pas sur `main`) */
export const erpTopbarStickyOffsetClass = 'top-[52px]'

export const academyCanvas = 'bg-[var(--brand-canvas)] dark:bg-[var(--brand-black)]'

export const academyCard =
  'rounded-lg border border-[#E2E8F0] bg-white text-[var(--brand-black)] shadow-[0_1px_3px_rgba(252,90,49,0.08)] ring-0 dark:border-border dark:bg-[var(--brand-black)] dark:text-[var(--brand-white)] dark:shadow-none'

export const academyCardHeader =
  'flex flex-row items-start justify-between gap-2 border-0 px-4 pb-0 pt-4'

export const academyCardContent = 'px-4 pb-4 pt-3'

export const academySearchInput =
  'h-10 rounded-md border-0 bg-white px-4 py-0 pl-10 text-sm font-normal text-[#1F2937] shadow-[0_1px_3px_rgba(0,0,0,0.06)] placeholder:text-[#6B7280] focus-visible:border-0 focus-visible:bg-white focus-visible:shadow-[0_1px_3px_rgba(0,0,0,0.06)] focus-visible:ring-1 focus-visible:ring-[#64748B]/35 focus-visible:ring-offset-0 dark:bg-muted dark:text-foreground dark:shadow-none dark:focus-visible:bg-muted dark:focus-visible:ring-1 dark:focus-visible:ring-border'

/** Icônes navigation / shell (gris ardoise, cohérent rail sidebar) */
export const academyNavIconClass = 'text-[#525866] dark:text-muted-foreground'

/** Onglets topbar — orange marque atténué (évite le plein #fc5a31 trop vif). */
export const topbarTabIconClass =
  'text-[color-mix(in_srgb,var(--brand-orange)_50%,#64748b)] dark:text-[color-mix(in_srgb,var(--brand-orange)_46%,#94a3b8)]'

export const topbarTabIconActiveClass =
  'text-[color-mix(in_srgb,var(--brand-orange)_78%,#374151)] dark:text-[color-mix(in_srgb,var(--brand-orange)_72%,#e2e8f0)]'

/**
 * CTA principal aligné sur les variables `--primary` / `--primary-foreground`
 * (évite `text-white` qui reste blanc en sombre sur fond `primary` clair).
 */
export const academyPrimaryToolbarButtonClass =
  'border-[var(--brand-orange)]/20 bg-[var(--brand-orange)] text-white shadow-xs hover:bg-[var(--brand-orange-light)] hover:text-white [&_svg]:!text-white [&_svg]:stroke-white dark:border-[var(--brand-orange)]/30 dark:bg-primary dark:hover:bg-[var(--brand-orange-light)]'

export const academyPrimarySolidButtonClass =
  'rounded-lg bg-[var(--brand-orange)] text-white hover:bg-[var(--brand-orange-light)] hover:text-white [&_svg]:!text-white [&_svg]:stroke-white dark:bg-primary dark:hover:bg-[var(--brand-orange-light)]'

/**
 * Badges / surfaces « positif » — pastels vert menthe / émeraude clair.
 */
export const academySuccessBadge =
  'inline-flex rounded-md border border-[var(--brand-green)]/45 bg-[color-mix(in_srgb,var(--brand-green)_12%,white)] px-2 py-0.5 text-xs font-medium text-[#1f7a4f] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-[var(--brand-green)]/35 dark:bg-[color-mix(in_srgb,var(--brand-green)_18%,var(--brand-navy))] dark:text-[color-mix(in_srgb,var(--brand-green)_70%,white)] dark:shadow-none'

export const academySuccessBgSoft =
  'bg-[color-mix(in_srgb,var(--brand-green)_18%,white)] text-[#1f7a4f] dark:bg-[color-mix(in_srgb,var(--brand-green)_22%,var(--brand-navy))] dark:text-[color-mix(in_srgb,var(--brand-green)_75%,white)]'

export const academySuccessBorderStrong =
  'border-[var(--brand-green)]/55 bg-[color-mix(in_srgb,var(--brand-green)_10%,white)] text-[#1f7a4f] dark:border-[var(--brand-green)]/40 dark:bg-[color-mix(in_srgb,var(--brand-green)_16%,var(--brand-navy))] dark:text-[color-mix(in_srgb,var(--brand-green)_80%,white)]'

export const academySuccessBorderMid =
  'border-[var(--brand-green)]/40 bg-[color-mix(in_srgb,var(--brand-green)_14%,white)] text-[#1f7a4f] dark:border-[var(--brand-green)]/30 dark:bg-[color-mix(in_srgb,var(--brand-green)_14%,var(--brand-navy))] dark:text-[color-mix(in_srgb,var(--brand-green)_75%,white)]'

export const academySuccessBorderSoft =
  'border-[var(--brand-green)]/30 bg-[color-mix(in_srgb,var(--brand-green)_8%,white)] text-[#1f7a4f] dark:border-[var(--brand-green)]/28 dark:bg-[color-mix(in_srgb,var(--brand-green)_12%,var(--brand-black))] dark:text-[color-mix(in_srgb,var(--brand-green)_70%,white)]'

export const academySuccessItemInteractive =
  'border-[var(--brand-green)]/40 bg-[color-mix(in_srgb,var(--brand-green)_14%,white)] text-[#1f7a4f] hover:bg-[color-mix(in_srgb,var(--brand-green)_22%,white)] dark:border-[var(--brand-green)]/28 dark:bg-[color-mix(in_srgb,var(--brand-green)_18%,var(--brand-navy))] dark:text-[color-mix(in_srgb,var(--brand-green)_80%,white)] dark:hover:bg-[color-mix(in_srgb,var(--brand-green)_26%,var(--brand-navy))]'

export const academySuccessSolid =
  'bg-[var(--brand-green)] text-[var(--brand-white)] hover:brightness-95 dark:bg-[var(--brand-green)] dark:text-[var(--brand-white)] dark:hover:brightness-110'

export const academySuccessTint =
  'bg-[color-mix(in_srgb,var(--brand-green)_16%,white)] text-[#1f7a4f] ring-1 ring-inset ring-[var(--brand-green)]/35 dark:bg-[color-mix(in_srgb,var(--brand-green)_18%,var(--brand-navy))] dark:text-[color-mix(in_srgb,var(--brand-green)_75%,white)] dark:ring-[var(--brand-green)]/30'

export const academySuccessIconTile =
  'bg-[color-mix(in_srgb,var(--brand-green)_22%,white)] text-[#1f7a4f] dark:bg-[color-mix(in_srgb,var(--brand-green)_24%,var(--brand-navy))] dark:text-[var(--brand-green)]'

export const academySuccessText = 'text-[#1f7a4f] dark:text-[var(--brand-green)]'

export const academySuccessTextMuted = 'text-[#1f7a4f]/88 dark:text-[color-mix(in_srgb,var(--brand-green)_75%,white)]/92'

export const academySuccessRowAccent =
  'border-l-[3px] border-l-[var(--brand-green)] bg-[color-mix(in_srgb,var(--brand-green)_10%,white)] text-[#1f7a4f] dark:border-l-[var(--brand-green)] dark:bg-[color-mix(in_srgb,var(--brand-green)_16%,var(--brand-navy))] dark:text-[color-mix(in_srgb,var(--brand-green)_80%,white)]'

export const academySuccessOutlineBadge =
  'border-[var(--brand-green)]/40 bg-[color-mix(in_srgb,var(--brand-green)_8%,white)] text-[#1f7a4f] dark:border-[var(--brand-green)]/35 dark:bg-[color-mix(in_srgb,var(--brand-green)_18%,var(--brand-navy))] dark:text-[color-mix(in_srgb,var(--brand-green)_75%,white)]'

export const academySuccessInternalMenuDelivered =
  'border-[var(--brand-green)]/55 bg-[color-mix(in_srgb,var(--brand-green)_14%,white)] text-[#1f7a4f] hover:bg-[color-mix(in_srgb,var(--brand-green)_22%,white)] dark:border-[var(--brand-green)]/45 dark:bg-[color-mix(in_srgb,var(--brand-green)_18%,var(--brand-navy))] dark:text-[color-mix(in_srgb,var(--brand-green)_80%,white)] dark:hover:bg-[color-mix(in_srgb,var(--brand-green)_26%,var(--brand-navy))]'

export const academySuccessInternalTriggerDelivered = academySuccessRowAccent

export const academySuccessFocusRing =
  'focus-visible:ring-2 focus-visible:ring-[var(--brand-green)]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background'

export const academySuccessInteractiveChip =
  'inline-flex w-auto max-w-full min-w-0 shrink-0 cursor-pointer items-center justify-center gap-1.5 border-2 border-[var(--brand-green)]/40 bg-card px-2.5 text-[11px] font-semibold text-[#1f7a4f] shadow-sm transition-[background-color,box-shadow,transform] hover:bg-[color-mix(in_srgb,var(--brand-green)_10%,white)] hover:shadow-md active:translate-y-px dark:border-[var(--brand-green)]/42 dark:bg-card dark:text-[color-mix(in_srgb,var(--brand-green)_75%,white)] dark:hover:bg-[color-mix(in_srgb,var(--brand-green)_16%,var(--brand-navy))]'

/** Badge menu latéral (pastille) */
export const academyNavBadge =
  'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-md bg-[#F3F4F6] px-1 text-[10px] font-semibold tabular-nums text-[#6B7280] dark:bg-muted dark:text-muted-foreground'

export const academyPill =
  'inline-flex w-fit rounded-md border-0 bg-[color-mix(in_srgb,var(--brand-green)_12%,white)] px-3 py-1 text-xs font-normal text-[#1f7a4f] dark:bg-[color-mix(in_srgb,var(--brand-green)_18%,var(--brand-navy))] dark:text-[color-mix(in_srgb,var(--brand-green)_75%,white)]'

export const academyTrendUp = 'text-[var(--brand-green)]'
export const academyTrendDown = 'text-[var(--brand-red)]'

export const ACADEMY = {
  canvas: '#F5F6F8',
  orange: '#FC5A31',
  orangeLight: '#F07A5F',
  turquoise: '#3EBF7A',
  blue: '#1A1B2E',
  navy: '#1A1B2E',
  pale: '#F8FAFC',
  gray: '#94A3B8',
  teal: '#3EBF7A',
  orangeVivid: '#FC5A31',
  yellow: '#F07A5F',
  navyDark: '#0D0D0D',
  brandDark: '#0D0D0D',
  salmon: '#F07A5F',
  positive: '#3EBF7A',
  negative: '#E84040',
  bellDot: '#FC5A31',
  text: '#0D0D0D',
  textMuted: '#94A3B8',
  border: '#E2E8F0',
  pillBg: 'color-mix(in srgb, var(--brand-green) 12%, white)',
  pillText: '#1f7a4f',
  gridLine: '#E2E8F0',
} as const
