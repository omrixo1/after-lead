/**
 * Garde-fou : fixtures AUDIT / seeds de test uniquement sur une DB de test
 * (nom contenant « test ») ou Jest, ou ALLOW_AUDIT_FIXTURES=1 (dev explicite).
 */
export function assertTestDatabase(databaseUrl = process.env.DATABASE_URL ?? ''): void {
  if (process.env.JEST_WORKER_ID || process.env.NODE_ENV === 'test') return
  if (process.env.ALLOW_AUDIT_FIXTURES === '1') return

  let dbName = ''
  try {
    dbName = (new URL(databaseUrl).pathname || '').replace(/^\//, '').split('?')[0] || ''
  } catch {
    dbName = databaseUrl
  }

  if (/test/i.test(dbName)) return

  throw new Error(
    `Refus : fixtures de test interdites sur la base « ${dbName || '?'} ». ` +
      `Utilisez une DB dont le nom contient « test », ou ALLOW_AUDIT_FIXTURES=1.`,
  )
}
