/**
 * User-managed calendars (Calendrier › Calendriers).
 *
 * - On in local Vite (`import.meta.env.DEV`), off in prod unless
 *   `VITE_CALENDAR_COLLECTIONS_ENABLED=true`.
 * - Live API by default (DB migrations applied). Opt back into mock with
 *   `VITE_CALENDAR_COLLECTIONS_API_LIVE=false`.
 */
export const CALENDAR_COLLECTIONS_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_CALENDAR_COLLECTIONS_ENABLED === 'true'

export const CALENDAR_COLLECTIONS_USE_MOCK =
  import.meta.env.VITE_CALENDAR_COLLECTIONS_API_LIVE === 'false'
