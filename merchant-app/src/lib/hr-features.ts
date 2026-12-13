/**
 * HR module (Employés + Performance / task earnings).
 *
 * - On in local Vite (`import.meta.env.DEV`), off in prod builds unless
 *   `VITE_HR_MODULE_ENABLED=true`.
 * - Data layer stays on the in-memory mock until `VITE_HR_API_LIVE=true`
 *   (after the HR migration + Nest `/hr/*` API exist). Mock mode never
 *   calls the API and never writes to the database.
 */
export const HR_MODULE_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_HR_MODULE_ENABLED === 'true'

/** true → local mock adapter; false → HTTP `/hr/*` (requires tables + API). */
export const HR_USE_MOCK = import.meta.env.VITE_HR_API_LIVE !== 'true'

export const HR_HOME_PATH = '/app/hr'
