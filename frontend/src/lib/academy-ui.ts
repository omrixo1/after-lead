/**
 * Charte visuelle ERP : chrome neutre (icônes nav) + succès en verts pastels / émeraude clair.
 */

export const academyShell =
  'academy-shell min-h-svh font-sans text-[#1F2937] antialiased dark:text-foreground'

/** Nom produit (sidebar) — ABC Favorit, plus grand que le corps UI */
export const erpAppBrandNameClass =
  'truncate font-brand text-xl font-medium leading-none tracking-tight text-[#121212] dark:text-foreground'

/** Bandeau chrome (sidebar marque + topbar) — hauteur et padding alignés */
export const erpShellChromeHeaderRowClass =
  'flex shrink-0 min-h-[52px] min-w-0 items-center gap-2 border-b border-slate-200/80 py-2 pl-2 pr-3 backdrop-blur dark:border-border/70 sm:pl-3 md:gap-3 md:px-5'

/** Sticky collé en haut du conteneur scroll (ex. `main`, déjà sous la topbar 52px) */
export const erpMainScrollStickyTopClass = 'top-0'

/** Offset sticky depuis le viewport (uniquement si le scroll est sur `body`, pas sur `main`) */
export const erpTopbarStickyOffsetClass = 'top-[52px]'

export const academyCanvas = 'bg-[#F5F6F8] dark:bg-background'

export const academyCard =
  'rounded-lg border border-[#E5E7EB] bg-white text-[#1F2937] shadow-[0_1px_3px_rgba(16,185,129,0.07)] ring-0 dark:border-border dark:bg-card dark:text-foreground dark:shadow-none'

export const academyCardHeader =
  'flex flex-row items-start justify-between gap-2 border-0 px-4 pb-0 pt-4'

export const academyCardContent = 'px-4 pb-4 pt-3'

export const academySearchInput =
  'h-10 rounded-md border-0 bg-white px-4 py-0 pl-10 text-sm font-normal text-[#1F2937] shadow-[0_1px_3px_rgba(0,0,0,0.06)] placeholder:text-[#6B7280] focus-visible:border-0 focus-visible:bg-white focus-visible:shadow-[0_1px_3px_rgba(0,0,0,0.06)] focus-visible:ring-1 focus-visible:ring-[#64748B]/35 focus-visible:ring-offset-0 dark:bg-muted dark:text-foreground dark:shadow-none dark:focus-visible:bg-muted dark:focus-visible:ring-1 dark:focus-visible:ring-border'

/** Icônes navigation / shell (gris ardoise, cohérent rail sidebar) */
export const academyNavIconClass = 'text-[#525866] dark:text-muted-foreground'

/**
 * CTA principal aligné sur les variables `--primary` / `--primary-foreground`
 * (évite `text-white` qui reste blanc en sombre sur fond `primary` clair).
 */
export const academyPrimaryToolbarButtonClass =
  'border-[#1F2937]/15 bg-[#1F2937] text-primary-foreground shadow-xs hover:bg-[#111827] dark:border-primary/30 dark:bg-primary dark:hover:bg-primary/90'

export const academyPrimarySolidButtonClass =
  'rounded-lg bg-[#1F2937] text-primary-foreground hover:bg-[#111827] dark:bg-primary dark:hover:bg-primary/90'

/**
 * Badges / surfaces « positif » — pastels vert menthe / émeraude clair.
 */
export const academySuccessBadge =
  'inline-flex rounded-md border border-[#6EE7B7]/75 bg-[#ECFDF5] px-2 py-0.5 text-xs font-medium text-[#166534] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-[#34D399]/35 dark:bg-[#064e3b]/55 dark:text-[#A7F3D0] dark:shadow-none'

export const academySuccessBgSoft =
  'bg-[#D1FAE5] text-[#166534] dark:bg-[#065f46]/45 dark:text-[#D1FAE5]'

export const academySuccessBorderStrong =
  'border-[#6EE7B7] bg-[#ECFDF5] text-[#14532D] dark:border-[#34D399]/40 dark:bg-[#064e3b]/50 dark:text-[#ECFDF5]'

export const academySuccessBorderMid =
  'border-[#86EFAC] bg-[#DCFCE7] text-[#166534] dark:border-[#34D399]/30 dark:bg-[#047857]/40 dark:text-[#F0FDF4]'

export const academySuccessBorderSoft =
  'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] dark:border-[#6EE7B7]/28 dark:bg-[#022c22] dark:text-[#BBF7D0]'

export const academySuccessItemInteractive =
  'border-[#86EFAC] bg-[#DCFCE7]/95 text-[#166534] hover:bg-[#BBF7D0] dark:border-[#34D399]/28 dark:bg-[#065f46]/50 dark:text-[#ECFDF5] dark:hover:bg-[#047857]/45'

/** CTA succès — émeraude saturée (lisible), léger en impression grâce au contraste blanc */
export const academySuccessSolid =
  'bg-[#059669] text-white hover:bg-[#047857] dark:bg-[#10B981] dark:text-[#022c22] dark:hover:bg-[#34D399]'

export const academySuccessTint =
  'bg-[#D1FAE5] text-[#166534] ring-1 ring-inset ring-[#6EE7B7]/55 dark:bg-[#064e3b]/40 dark:text-[#A7F3D0] dark:ring-[#34D399]/35'

export const academySuccessIconTile =
  'bg-[#A7F3D0]/55 text-[#047857] dark:bg-[#059669]/30 dark:text-[#6EE7B7]'

export const academySuccessText = 'text-[#15803D] dark:text-[#86EFAC]'

export const academySuccessTextMuted = 'text-[#166534]/88 dark:text-[#BBF7D0]/92'

export const academySuccessRowAccent =
  'border-l-[3px] border-l-[#34D399] bg-[#ECFDF5] text-[#14532D] dark:border-l-[#6EE7B7] dark:bg-[#064e3b]/45 dark:text-[#ECFDF5]'

export const academySuccessOutlineBadge =
  'border-[#86EFAC] bg-[#F0FDF4] text-[#166534] dark:border-[#34D399]/35 dark:bg-[#047857]/35 dark:text-[#D1FAE5]'

export const academySuccessInternalMenuDelivered =
  'border-[#34D399]/55 bg-[#DCFCE7]/92 text-[#166534] hover:bg-[#BBF7D0] dark:border-[#10B981]/45 dark:bg-[#064e3b]/48 dark:text-[#D1FAE5] dark:hover:bg-[#047857]/48'

export const academySuccessInternalTriggerDelivered = academySuccessRowAccent

export const academySuccessFocusRing =
  'focus-visible:ring-2 focus-visible:ring-[#34D399]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background'

export const academySuccessInteractiveChip =
  'inline-flex w-auto max-w-full min-w-0 shrink-0 cursor-pointer items-center justify-center gap-1.5 border-2 border-[#86EFAC] bg-card px-2.5 text-[11px] font-semibold text-[#166534] shadow-sm transition-[background-color,box-shadow,transform] hover:bg-[#ECFDF5] hover:shadow-md active:translate-y-px dark:border-[#34D399]/42 dark:bg-card dark:text-[#A7F3D0] dark:hover:bg-[#064e3b]/45'

/** Badge menu latéral (pastille) */
export const academyNavBadge =
  'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-md bg-[#F3F4F6] px-1 text-[10px] font-semibold tabular-nums text-[#6B7280] dark:bg-muted dark:text-muted-foreground'

export const academyPill =
  'inline-flex w-fit rounded-md border-0 bg-[#ECFDF5] px-3 py-1 text-xs font-normal text-[#166534] dark:bg-[#064e3b]/35 dark:text-[#D1FAE5]'

export const academyTrendUp = 'text-[#059669]'
export const academyTrendDown = 'text-[#E53935]'

export const ACADEMY = {
  canvas: '#F5F6F8',
  orange: '#059669',
  turquoise: '#10B981',
  blue: '#047857',
  navy: '#14532D',
  pale: '#F0FDF4',
  gray: '#6B7280',
  teal: '#34D399',
  orangeVivid: '#6EE7B7',
  yellow: '#CA8A04',
  navyDark: '#022C22',
  brandDark: '#047857',
  salmon: '#FB923C',
  positive: '#10B981',
  negative: '#E53935',
  bellDot: '#34D399',
  text: '#1F2937',
  textMuted: '#6B7280',
  border: '#E5E7EB',
  pillBg: '#ECFDF5',
  pillText: '#166534',
  gridLine: '#E5E7EB',
} as const
