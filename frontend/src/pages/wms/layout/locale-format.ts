import type { AppLocale } from '@/lib/locale-preferences'
import {
  metersToUnit,
  type LengthUnit,
} from '@/pages/wms/layout/designer/units'

function intlLocale(locale: AppLocale): string {
  if (locale === 'fr') return 'fr-FR'
  if (locale === 'ar') return 'ar'
  return 'en-US'
}

/** Locale-aware length display, e.g. FR "12,5 m", EN "12.5 m". */
export function formatLengthLocale(
  meters: number,
  locale: AppLocale,
  unit: LengthUnit = 'm',
  opts?: { maximumFractionDigits?: number },
): string {
  const digits =
    opts?.maximumFractionDigits ?? (unit === 'm' ? 2 : unit === 'cm' ? 1 : 0)
  const v = metersToUnit(meters, unit)
  const formatted = new Intl.NumberFormat(intlLocale(locale), {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  }).format(v)
  return `${formatted} ${unit}`
}

export function formatNumberLocale(
  value: number,
  locale: AppLocale,
  opts?: { maximumFractionDigits?: number },
): string {
  return new Intl.NumberFormat(intlLocale(locale), {
    maximumFractionDigits: opts?.maximumFractionDigits ?? 2,
  }).format(value)
}

export function formatAreaLocale(m2: number, locale: AppLocale): string {
  return `${formatNumberLocale(m2, locale, { maximumFractionDigits: 1 })} m²`
}
