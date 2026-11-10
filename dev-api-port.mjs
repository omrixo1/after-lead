/** Port Nest en développement local — source unique (frontend Vite, Nest, messages). */
export const DEV_API_PORT = 5001
export const DEV_API_ORIGIN = `http://localhost:${DEV_API_PORT}`

/**
 * Serveurs de test temporaires (captures, e2e manuels) : jamais sur le port dev.
 * `npm run test-server:api` / `test-server:app` / `test-server:admin` (voir docs/DATABASE.md).
 */
export const TEST_SERVER_FLAG = 'AFTERLEAD_TEST_SERVER'
export const TEST_API_PORT = Number(process.env.TEST_API_PORT) || 5099
export const TEST_API_ORIGIN = `http://localhost:${TEST_API_PORT}`
export const TEST_APP_PORT = Number(process.env.TEST_APP_PORT) || 3005
export const TEST_ADMIN_PORT = Number(process.env.TEST_ADMIN_PORT) || 3007

export function isTestServer(env = process.env) {
  return env[TEST_SERVER_FLAG] === '1'
}

/** Lève une erreur si une URL vise l’API dev (port 5001) — appelé par les serveurs de test. */
export function assertNotDevApi(label, value) {
  if (!value) return
  let port
  try {
    const url = new URL(String(value))
    port = Number(url.port) || (url.protocol === 'https:' ? 443 : 80)
  } catch {
    port = Number(value)
  }
  if (port === DEV_API_PORT) {
    throw new Error(
      `[test-server] ${label} points at the dev API port ${DEV_API_PORT}. ` +
        `Test servers must use TEST_API_PORT (default 5099).`,
    )
  }
}

/** Lève une erreur si DATABASE_URL n’est pas une base Postgres locale (jamais Supabase). */
export function assertLocalDatabase(label, value) {
  let host = ''
  try {
    host = new URL(String(value)).hostname
  } catch {
    throw new Error(`[test-server] ${label} is not a valid database URL.`)
  }
  if (/supabase\.(co|com)$/i.test(host) || /pooler/i.test(host) || !['127.0.0.1', 'localhost', '::1'].includes(host)) {
    throw new Error(`[test-server] ${label} must be a local Postgres (got host ${host}). Supabase is refused.`)
  }
}
