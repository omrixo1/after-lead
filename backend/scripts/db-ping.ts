/**
 * Test TCP vers Postgres (DIRECT_URL / DATABASE_URL du .env).
 * Usage : npm run db:ping
 */
import 'dotenv/config'

import { Client } from 'pg'

import { describeDatabaseMode, isLocalDbHost, resolveRuntimeDatabaseUrl } from '../src/prisma/db-url'

function maskUrl(connectionString: string): string {
  return connectionString.replace(/:\/\/([^:]*):([^@]*)@/, '://$1:****@')
}

async function main() {
  let url = resolveRuntimeDatabaseUrl()
  if (!url) {
    console.error('DATABASE_URL / DIRECT_URL absent du .env')
    process.exit(1)
  }

  const info = describeDatabaseMode(url)
  if (!isLocalDbHost(info.host) && !url.includes('sslmode=')) {
    url = `${url}${url.includes('?') ? '&' : '?'}sslmode=require`
    console.warn('Aucun sslmode — ajout de sslmode=require pour ce test (DB distante).')
  }

  console.log('Test connexion :', maskUrl(url))
  console.log(`host=${info.host} port=${info.port} database=${info.database} mode=${info.mode}`)

  const client = new Client({
    connectionString: url,
    connectionTimeoutMillis: 20000,
  })

  try {
    await client.connect()
    const { rows } = await client.query('SELECT current_database() AS db, inet_server_addr() AS addr')
    console.log('OK — connecté.', rows[0])
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error('Échec :', msg)
    console.error(`
Pistes (dev local) :
  • docker compose --profile dev up -d postgres
  • DATABASE_URL=postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead
  • npm run db:local
`)
    process.exit(1)
  } finally {
    await client.end().catch(() => {})
  }
}

main()
