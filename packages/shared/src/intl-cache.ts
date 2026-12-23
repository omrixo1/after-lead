/**
 * Building an `Intl` formatter costs far more than using it: one per locale + options, kept for
 * the session. Lists and calendars format hundreds of values per render.
 */
const dates = new Map<string, Intl.DateTimeFormat>()
const numbers = new Map<string, Intl.NumberFormat>()

export function dateFormatter(locale: string, options: Intl.DateTimeFormatOptions = {}): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`
  let found = dates.get(key)
  if (!found) dates.set(key, (found = new Intl.DateTimeFormat(locale, options)))
  return found
}

export function numberFormatter(locale: string, options: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(options)}`
  let found = numbers.get(key)
  if (!found) numbers.set(key, (found = new Intl.NumberFormat(locale, options)))
  return found
}
