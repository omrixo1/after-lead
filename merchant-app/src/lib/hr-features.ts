/**
 * HR module (« Équipe & RH »).
 *
 * - On in local Vite (`import.meta.env.DEV`), off in prod unless
 *   `VITE_HR_MODULE_ENABLED=true`.
 * - In-memory mock until `VITE_HR_API_LIVE=true` (after migration + Nest `/hr/*`).
 *   Mock never calls the API and never writes to the database.
 */
export const HR_MODULE_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_HR_MODULE_ENABLED === 'true'

export const HR_USE_MOCK = import.meta.env.VITE_HR_API_LIVE !== 'true'

export const HR_HOME_PATH = '/app/hr/employees'
