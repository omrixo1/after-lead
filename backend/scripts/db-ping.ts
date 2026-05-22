/**
 * Test TCP/SSL vers Postgres (utilise DIRECT_URL depuis .env — migrations Prisma).
 * Usage : npm run db:ping
 *
 * Masque le mot de passe dans les logs.
 */
import 'dotenv/config'

import { Client } from 'pg'

function maskUrl(connectionString: string): string {
  return connectionString.replace(/:\/\/([^:]*):([^@]*)@/, '://$1:****@')
}

async function main() {
  let url = process.env.DIRECT_URL?.trim()
  if (!url) {
    console.error(
      'DIRECT_URL absent du .env (connexion utilisée pour prisma migrate deploy).',
    )
    process.exit(1)
  }

  if (!url.includes('sslmode=')) {
    url = `${url}${url.includes('?') ? '&' : '?'}sslmode=require`
    console.warn(
      'Aucun sslmode dans l’URL — ajout de ?sslmode=require pour ce test.',
    )
  }

  console.log('Test connexion :', maskUrl(url))

  const client = new Client({
    connectionString: url,
    connectionTimeoutMillis: 20000,
  })

  try {
    await client.connect()
    const { rows } = await client.query('SELECT current_database() AS db')
    console.log('OK — connecté.', rows[0])
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error('Échec :', msg)
    console.error(`
Pistes :
  • Projet Supabase en pause ? (dashboard → Restore)
  • Réseau / VPN / pare-feu bloquant le port 5432 ou 6543
  • IPv6 : si « db.xxx.supabase.co » échoue, adapte DIRECT_URL / DATABASE_URL
    la chaîne « Session pool » du dashboard (host …pooler.supabase.com:5432)
    au lieu du host « db. » — voir README (section P1001).
  • Mot de passe DB réinitialisé dans Supabase ?
`)
    process.exit(1)
  } finally {
    await client.end().catch(() => {})
  }
}

main()
