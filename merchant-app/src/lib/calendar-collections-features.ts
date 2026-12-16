/**
 * User-managed calendars (Calendrier › Calendriers).
 *
 * - On in local Vite (`import.meta.env.DEV`), off in prod unless
 *   `VITE_CALENDAR_COLLECTIONS_ENABLED=true`.
 * - In-memory / localStorage mock until `VITE_CALENDAR_COLLECTIONS_API_LIVE=true`
 *   (after migrations_pending/20261216190000_calendar_collections + Nest API).
 */
export const CALENDAR_COLLECTIONS_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_CALENDAR_COLLECTIONS_ENABLED === 'true'

export const CALENDAR_COLLECTIONS_USE_MOCK =
  import.meta.env.VITE_CALENDAR_COLLECTIONS_API_LIVE !== 'true'
