import { cn } from '@/lib/utils'
import { getAppLocale, translate } from '@/lib/i18n'

/** Tracé du symbole — identique à afterlead_stroke_v2.html */
const AFTER_LEAD_MARK_PATH =
  'M0,322.58C103.77,218.81,211.3,113.16,315.29,9.28c5.95-5.95,14.01-9.28,22.42-9.28h138.2v206.22c0,4.89,3.96,8.85,8.85,8.85h84.74s0,107.52,0,107.52h-95.58c-.61-30.96.45-65.25.13-96.77-.05-4.86-4-8.76-8.86-8.77-11.42,0-21.44-.02-33.31-.02-2.42,0-4.74.95-6.45,2.66-32.29,32.29-67.96,68.01-100.25,100.3-1.67,1.67-3.92,2.59-6.28,2.58-105.67-.6-213.27.67-318.9.02Z'

const STROKE_PATH_LENGTH = 2200

type AfterLeadLoadingMarkProps = {
  className?: string
  size?: 'sm' | 'md' | 'lg'
}

const markSizeClass: Record<NonNullable<AfterLeadLoadingMarkProps['size']>, string> = {
  sm: 'h-9 w-[63px]',
  md: 'h-11 w-[77px]',
  lg: 'h-12 w-[84px]',
}

export function AfterLeadLoadingMark({ className, size = 'md' }: AfterLeadLoadingMarkProps) {
  return (
    <div className={cn('flex items-center justify-center', className)}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 569.5 322.77"
        role="img"
        aria-hidden
        overflow="visible"
        shapeRendering="geometricPrecision"
        className={cn('after-lead-loading-svg block shrink-0', markSizeClass[size])}
        preserveAspectRatio="xMidYMid meet"
      >
        <path fill="#fc5a31" opacity={0.07} d={AFTER_LEAD_MARK_PATH} />
        <path
          pathLength={STROKE_PATH_LENGTH}
          className="after-lead-stroke-draw"
          d={AFTER_LEAD_MARK_PATH}
        />
      </svg>
    </div>
  )
}

export type PageLogoLoaderVariant = 'page' | 'inline' | 'screen'

type PageLogoLoaderProps = {
  className?: string
  /**
   * `page` : zone contenu AppLayout (plein blur, sans boîte)
   * `inline` : bandeau dans une page (table, section)
   * `screen` : auth / plein écran
   * @deprecated alias de `page` — ancien `route` / `card`
   */
  variant?: PageLogoLoaderVariant | 'route' | 'card'
}

const variantLayoutClass: Record<PageLogoLoaderVariant, string> = {
  page: cn(
    'mx-auto w-full max-w-[var(--erp-content-max-width,1642px)]',
    'min-h-[calc(100dvh-var(--topbar-height,52px)-11rem)]',
  ),
  inline: 'w-full min-h-[min(28vh,220px)]',
  screen: 'w-full min-h-svh max-w-none',
}

function normalizeVariant(variant: PageLogoLoaderProps['variant']): PageLogoLoaderVariant {
  if (variant === 'route' || variant === 'card') return 'page'
  return variant ?? 'page'
}

/** Logo centré + blur sur toute la surface (pas de carte / boîte). */
export function PageLogoLoader({ className, variant }: PageLogoLoaderProps) {
  const v = normalizeVariant(variant)

  return (
    <div
      className={cn('after-lead-page-loading relative flex items-center justify-center', variantLayoutClass[v], className)}
      role="status"
      aria-busy="true"
      aria-label={translate(getAppLocale(), 'common.loading')}
    >
      <AfterLeadLoadingMark className="relative z-10" size="md" />
    </div>
  )
}

type ErpPageLoadingCardProps = {
  className?: string
}

/** Pleine zone de page — même rendu que PageLogoLoader (sans Card). */
export function ErpPageLoadingCard({ className }: ErpPageLoadingCardProps) {
  return <PageLogoLoader variant="page" className={className} />
}
