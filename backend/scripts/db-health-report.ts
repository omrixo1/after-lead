/**
 * READ-ONLY production DB health report (DIRECT_URL / session :5432).
 *
 * Usage: npm run db:health
 *
 * Opens one pg connection, sets the session READ ONLY + statement_timeout,
 * writes Markdown tables to docs/db-health/report-YYYYMMDD-HHmm.md.
 * Never prints the connection string or secrets — host/port/db only.
 */
import 'dotenv/config'

import { mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'

import { Client } from 'pg'

import { parseDatabaseUrl } from '../src/prisma/db-url'

type Row = Record<string, unknown>

function stampLocal(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

function esc(v: unknown): string {
  if (v == null) return ''
  const s = String(v).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|')
  return s.length > 200 ? `${s.slice(0, 197)}…` : s
}

function mdTable(headers: string[], rows: Row[]): string {
  if (!rows.length) return '_No rows._\n'
  const keys = headers
  const head = `| ${keys.join(' | ')} |`
  const sep = `| ${keys.map(() => '---').join(' | ')} |`
  const body = rows
    .map((r) => `| ${keys.map((k) => esc(r[k])).join(' | ')} |`)
    .join('\n')
  return `${head}\n${sep}\n${body}\n`
}

function resolveDirectUrl(): { url: string; host: string; port: string; database: string } {
  const raw = process.env.DIRECT_URL?.trim()
  if (!raw) {
    throw new Error('DIRECT_URL is required (session pooler :5432). Refusing DATABASE_URL/pgbouncer.')
  }
  const info = parseDatabaseUrl(raw)
  if (info.pgbouncer || info.port === '6543') {
    throw new Error(
      `DIRECT_URL looks like a transaction pooler (port=${info.port}, pgbouncer=${info.pgbouncer}). Use session :5432.`,
    )
  }
  // Prefer Client `ssl` option over URL sslmode (pg v8 treats require≈verify-full).
  const url = raw.replace(/([?&])sslmode=[^&]*/g, '$1').replace(/[?&]$/, '')
  return { url, host: info.host, port: info.port, database: info.database }
}

async function section(
  client: Client,
  lines: string[],
  title: string,
  sql: string,
  headers: string[],
  mapRow?: (r: Row) => Row,
): Promise<void> {
  lines.push(`## ${title}\n`)
  try {
    const { rows } = await client.query(sql)
    const mapped = mapRow ? (rows as Row[]).map(mapRow) : (rows as Row[])
    lines.push(mdTable(headers, mapped))
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    lines.push(`_Section error:_ \`${esc(msg)}\`\n`)
  }
  lines.push('')
}

async function main() {
  const { url, host, port, database } = resolveDirectUrl()
  console.log(`db-health: connecting host=${host} port=${port} database=${database} (READ ONLY)`)

  const remote = !['localhost', '127.0.0.1', '::1'].includes(host)
  const client = new Client({
    connectionString: url,
    connectionTimeoutMillis: 20_000,
    // Remote (Supabase) TLS: accept pooler chain; never log the URL.
    ssl: remote ? { rejectUnauthorized: false } : undefined,
  })

  const lines: string[] = []
  const generatedAt = new Date().toISOString()
  lines.push(`# DB health report`)
  lines.push('')
  lines.push(`- Generated: ${generatedAt}`)
  lines.push(`- Host: \`${host}\``)
  lines.push(`- Port: \`${port}\``)
  lines.push(`- Database: \`${database}\``)
  lines.push(`- Mode: READ ONLY session, statement_timeout=30s`)
  lines.push('')

  try {
    await client.connect()
    await client.query(`SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY`)
    await client.query(`SET statement_timeout = '30s'`)

    // 1. Server
    await section(
      client,
      lines,
      '1. Server',
      `
      SELECT
        version() AS version,
        pg_size_pretty(pg_database_size(current_database())) AS database_size,
        (SELECT setting FROM pg_settings WHERE name = 'max_connections') AS max_connections,
        (SELECT setting FROM pg_settings WHERE name = 'shared_buffers') AS shared_buffers,
        (SELECT setting FROM pg_settings WHERE name = 'work_mem') AS work_mem,
        (SELECT string_agg(extname, ', ' ORDER BY extname) FROM pg_extension) AS extensions
      `,
      ['version', 'database_size', 'max_connections', 'shared_buffers', 'work_mem', 'extensions'],
      (r) => ({
        ...r,
        version: String(r.version ?? '').split(',')[0]?.trim() ?? r.version,
      }),
    )

    // 2. Connections
    await section(
      client,
      lines,
      '2. Connections — by state / application / user',
      `
      SELECT
        state,
        COALESCE(NULLIF(application_name, ''), '(none)') AS application_name,
        usename,
        COUNT(*)::int AS connections
      FROM pg_stat_activity
      WHERE datname = current_database()
      GROUP BY 1, 2, 3
      ORDER BY connections DESC, state NULLS LAST
      `,
      ['state', 'application_name', 'usename', 'connections'],
    )
    await section(
      client,
      lines,
      '2b. Oldest transaction / idle-in-transaction > 1 min',
      `
      SELECT
        pid,
        usename,
        state,
        COALESCE(NULLIF(application_name, ''), '(none)') AS application_name,
        ROUND(EXTRACT(EPOCH FROM (now() - xact_start))::numeric, 1) AS xact_age_s,
        ROUND(EXTRACT(EPOCH FROM (now() - state_change))::numeric, 1) AS state_age_s,
        LEFT(query, 120) AS query_preview
      FROM pg_stat_activity
      WHERE datname = current_database()
        AND (
          xact_start IS NOT NULL
          OR (state = 'idle in transaction' AND state_change < now() - interval '1 minute')
        )
      ORDER BY xact_start NULLS LAST
      LIMIT 30
      `,
      ['pid', 'usename', 'state', 'application_name', 'xact_age_s', 'state_age_s', 'query_preview'],
    )

    // 3. Long queries & locks
    await section(
      client,
      lines,
      '3. Active queries > 5 s',
      `
      SELECT
        pid,
        usename,
        COALESCE(NULLIF(application_name, ''), '(none)') AS application_name,
        ROUND(EXTRACT(EPOCH FROM (now() - query_start))::numeric, 1) AS runtime_s,
        wait_event_type,
        wait_event,
        LEFT(query, 120) AS query_preview
      FROM pg_stat_activity
      WHERE datname = current_database()
        AND state = 'active'
        AND query_start < now() - interval '5 seconds'
        AND pid <> pg_backend_pid()
      ORDER BY query_start
      LIMIT 40
      `,
      ['pid', 'usename', 'application_name', 'runtime_s', 'wait_event_type', 'wait_event', 'query_preview'],
    )
    await section(
      client,
      lines,
      '3b. Blocked / blocking pids',
      `
      SELECT
        blocked.pid AS blocked_pid,
        blocking.pid AS blocking_pid,
        blocked.usename AS blocked_user,
        blocking.usename AS blocking_user,
        LEFT(blocked.query, 100) AS blocked_query,
        LEFT(blocking.query, 100) AS blocking_query
      FROM pg_stat_activity blocked
      JOIN pg_locks bl ON bl.pid = blocked.pid AND NOT bl.granted
      JOIN pg_locks gl
        ON gl.locktype = bl.locktype
       AND gl.database IS NOT DISTINCT FROM bl.database
       AND gl.relation IS NOT DISTINCT FROM bl.relation
       AND gl.page IS NOT DISTINCT FROM bl.page
       AND gl.tuple IS NOT DISTINCT FROM bl.tuple
       AND gl.virtualxid IS NOT DISTINCT FROM bl.virtualxid
       AND gl.transactionid IS NOT DISTINCT FROM bl.transactionid
       AND gl.classid IS NOT DISTINCT FROM bl.classid
       AND gl.objid IS NOT DISTINCT FROM bl.objid
       AND gl.objsubid IS NOT DISTINCT FROM bl.objsubid
       AND gl.pid <> bl.pid
       AND gl.granted
      JOIN pg_stat_activity blocking ON blocking.pid = gl.pid
      WHERE blocked.datname = current_database()
      LIMIT 40
      `,
      ['blocked_pid', 'blocking_pid', 'blocked_user', 'blocking_user', 'blocked_query', 'blocking_query'],
    )

    // 4. Table sizes
    await section(
      client,
      lines,
      '4. Top 30 tables by total size',
      `
      SELECT
        n.nspname AS schema,
        c.relname AS table,
        pg_size_pretty(pg_total_relation_size(c.oid)) AS total_size,
        pg_size_pretty(pg_relation_size(c.oid)) AS table_size,
        pg_size_pretty(pg_indexes_size(c.oid)) AS index_size,
        COALESCE(s.n_live_tup, 0)::bigint AS n_live_tup,
        COALESCE(s.n_dead_tup, 0)::bigint AS n_dead_tup,
        CASE
          WHEN COALESCE(s.n_live_tup, 0) + COALESCE(s.n_dead_tup, 0) = 0 THEN 0
          ELSE ROUND(
            100.0 * COALESCE(s.n_dead_tup, 0)
            / (COALESCE(s.n_live_tup, 0) + COALESCE(s.n_dead_tup, 0)),
            2
          )
        END AS dead_pct,
        s.last_autovacuum,
        s.last_autoanalyze
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
      WHERE c.relkind = 'r'
        AND n.nspname NOT IN ('pg_catalog', 'information_schema')
      ORDER BY pg_total_relation_size(c.oid) DESC
      LIMIT 30
      `,
      [
        'schema',
        'table',
        'total_size',
        'table_size',
        'index_size',
        'n_live_tup',
        'n_dead_tup',
        'dead_pct',
        'last_autovacuum',
        'last_autoanalyze',
      ],
    )

    // 5. Seq-scan hotspots
    await section(
      client,
      lines,
      '5. Seq-scan hotspots (seq_scan > idx_scan, n_live_tup > 1000)',
      `
      SELECT
        schemaname AS schema,
        relname AS table,
        seq_scan,
        seq_tup_read,
        idx_scan,
        n_live_tup
      FROM pg_stat_user_tables
      WHERE seq_scan > COALESCE(idx_scan, 0)
        AND n_live_tup > 1000
      ORDER BY seq_tup_read DESC
      LIMIT 40
      `,
      ['schema', 'table', 'seq_scan', 'seq_tup_read', 'idx_scan', 'n_live_tup'],
    )

    // 6. Unused indexes
    await section(
      client,
      lines,
      '6. Unused indexes (idx_scan = 0, not unique/PK)',
      `
      SELECT
        n.nspname AS schema,
        t.relname AS table,
        i.relname AS index,
        pg_size_pretty(pg_relation_size(i.oid)) AS index_size,
        pg_relation_size(i.oid) AS index_bytes
      FROM pg_stat_user_indexes ui
      JOIN pg_index x ON x.indexrelid = ui.indexrelid
      JOIN pg_class i ON i.oid = ui.indexrelid
      JOIN pg_class t ON t.oid = ui.relid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE ui.idx_scan = 0
        AND NOT x.indisunique
        AND NOT x.indisprimary
        AND n.nspname NOT IN ('pg_catalog', 'information_schema')
      ORDER BY pg_relation_size(i.oid) DESC
      LIMIT 50
      `,
      ['schema', 'table', 'index', 'index_size', 'index_bytes'],
    )

    // 7. Duplicate indexes
    await section(
      client,
      lines,
      '7. Duplicate indexes (same table + same column list)',
      `
      WITH idx AS (
        SELECT
          n.nspname AS schema,
          t.relname AS table,
          i.relname AS index,
          x.indrelid,
          x.indkey::text AS cols,
          x.indclass::text AS opclasses,
          COALESCE(x.indpred::text, '') AS pred,
          pg_get_indexdef(i.oid) AS indexdef
        FROM pg_index x
        JOIN pg_class i ON i.oid = x.indexrelid
        JOIN pg_class t ON t.oid = x.indrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
          AND i.relkind = 'i'
      )
      SELECT
        a.schema,
        a.table,
        a.index AS index_a,
        b.index AS index_b,
        a.cols AS columns
      FROM idx a
      JOIN idx b
        ON a.indrelid = b.indrelid
       AND a.cols = b.cols
       AND a.opclasses = b.opclasses
       AND a.pred = b.pred
       AND a.index < b.index
      ORDER BY a.schema, a.table, a.index
      LIMIT 50
      `,
      ['schema', 'table', 'index_a', 'index_b', 'columns'],
    )

    // 8. Missing FK indexes
    await section(
      client,
      lines,
      '8. Missing FK indexes (no index on leading FK column(s))',
      `
      SELECT
        c.conrelid::regclass::text AS table,
        c.conname AS fk_name,
        pg_get_constraintdef(c.oid) AS fk_def
      FROM pg_constraint c
      WHERE c.contype = 'f'
        AND NOT EXISTS (
          SELECT 1
          FROM pg_index i
          WHERE i.indrelid = c.conrelid
            AND i.indkey[0] = c.conkey[1]
        )
      ORDER BY 1, 2
      LIMIT 80
      `,
      ['table', 'fk_name', 'fk_def'],
    )

    // 9. Cache hit ratio
    await section(
      client,
      lines,
      '9. Cache hit ratio (heap + index)',
      `
      SELECT
        'heap' AS kind,
        SUM(heap_blks_read)::bigint AS blks_read,
        SUM(heap_blks_hit)::bigint AS blks_hit,
        CASE
          WHEN SUM(heap_blks_hit) + SUM(heap_blks_read) = 0 THEN NULL
          ELSE ROUND(
            100.0 * SUM(heap_blks_hit)
            / (SUM(heap_blks_hit) + SUM(heap_blks_read)),
            3
          )
        END AS hit_pct
      FROM pg_statio_user_tables
      UNION ALL
      SELECT
        'index' AS kind,
        SUM(idx_blks_read)::bigint,
        SUM(idx_blks_hit)::bigint,
        CASE
          WHEN SUM(idx_blks_hit) + SUM(idx_blks_read) = 0 THEN NULL
          ELSE ROUND(
            100.0 * SUM(idx_blks_hit)
            / (SUM(idx_blks_hit) + SUM(idx_blks_read)),
            3
          )
        END
      FROM pg_statio_user_indexes
      `,
      ['kind', 'blks_read', 'blks_hit', 'hit_pct'],
    )

    // 10. pg_stat_statements
    await section(
      client,
      lines,
      '10. pg_stat_statements — top 25 by total_exec_time',
      `
      SELECT
        calls,
        ROUND(mean_exec_time::numeric, 2) AS mean_ms,
        ROUND(total_exec_time::numeric, 1) AS total_ms,
        rows,
        LEFT(query, 150) AS query
      FROM pg_stat_statements
      WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
      ORDER BY total_exec_time DESC
      LIMIT 25
      `,
      ['calls', 'mean_ms', 'total_ms', 'rows', 'query'],
    )
    await section(
      client,
      lines,
      '10b. pg_stat_statements — top 15 by mean_exec_time (calls ≥ 5)',
      `
      SELECT
        calls,
        ROUND(mean_exec_time::numeric, 2) AS mean_ms,
        ROUND(total_exec_time::numeric, 1) AS total_ms,
        rows,
        LEFT(query, 150) AS query
      FROM pg_stat_statements
      WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
        AND calls >= 5
      ORDER BY mean_exec_time DESC
      LIMIT 15
      `,
      ['calls', 'mean_ms', 'total_ms', 'rows', 'query'],
    )

    // 11. Tenant scoping
    await section(
      client,
      lines,
      '11. Tables with "tenantId" column missing a leading tenantId index',
      `
      SELECT
        n.nspname AS schema,
        c.relname AS table
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_attribute a
        ON a.attrelid = c.oid
       AND a.attname = 'tenantId'
       AND NOT a.attisdropped
       AND a.attnum > 0
      WHERE c.relkind = 'r'
        AND n.nspname = 'public'
        AND NOT EXISTS (
          SELECT 1
          FROM pg_index i
          WHERE i.indrelid = c.oid
            AND i.indkey[0] = a.attnum
        )
      ORDER BY 1, 2
      `,
      ['schema', 'table'],
    )

    // 12. Security
    await section(
      client,
      lines,
      '12. Public tables with RLS disabled',
      `
      SELECT
        n.nspname AS schema,
        c.relname AS table,
        c.relrowsecurity AS rls_enabled,
        c.relforcerowsecurity AS rls_forced
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind = 'r'
        AND n.nspname = 'public'
        AND c.relrowsecurity = false
      ORDER BY c.relname
      `,
      ['schema', 'table', 'rls_enabled', 'rls_forced'],
    )
    await section(
      client,
      lines,
      '12b. Grants to anon / authenticated on public tables',
      `
      SELECT
        table_schema AS schema,
        table_name AS table,
        grantee,
        string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
      FROM information_schema.role_table_grants
      WHERE table_schema = 'public'
        AND grantee IN ('anon', 'authenticated', 'service_role')
      GROUP BY 1, 2, 3
      ORDER BY 1, 2, 3
      LIMIT 200
      `,
      ['schema', 'table', 'grantee', 'privileges'],
    )

    // 13. Prisma migrations
    await section(
      client,
      lines,
      '13. Prisma — unfinished or rolled-back migrations',
      `
      SELECT
        migration_name,
        started_at,
        finished_at,
        rolled_back_at,
        applied_steps_count
      FROM "_prisma_migrations"
      WHERE finished_at IS NULL
         OR rolled_back_at IS NOT NULL
      ORDER BY started_at DESC NULLS LAST
      LIMIT 50
      `,
      ['migration_name', 'started_at', 'finished_at', 'rolled_back_at', 'applied_steps_count'],
    )
    await section(
      client,
      lines,
      '13b. Last 10 applied migrations',
      `
      SELECT
        migration_name,
        finished_at,
        applied_steps_count
      FROM "_prisma_migrations"
      WHERE finished_at IS NOT NULL
        AND rolled_back_at IS NULL
      ORDER BY finished_at DESC
      LIMIT 10
      `,
      ['migration_name', 'finished_at', 'applied_steps_count'],
    )


    // 14. Sequences near int4 limits
    await section(
      client,
      lines,
      '14. Int4 serial/identity sequences > 50% of max',
      `
      SELECT
        n.nspname AS schema,
        t.relname AS table,
        a.attname AS column,
        s.relname AS sequence,
        seq.last_value,
        ROUND(100.0 * seq.last_value / 2147483647.0, 2) AS pct_of_int4_max
      FROM pg_class t
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN pg_attribute a
        ON a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
       AND a.atttypid = 'integer'::regtype
      JOIN pg_depend d
        ON d.refobjid = t.oid AND d.refobjsubid = a.attnum AND d.deptype IN ('a', 'i')
      JOIN pg_class s ON s.oid = d.objid AND s.relkind = 'S'
      JOIN pg_sequences seq
        ON seq.schemaname = n.nspname AND seq.sequencename = s.relname
      WHERE t.relkind = 'r'
        AND n.nspname = 'public'
        AND seq.last_value > 2147483647::bigint / 2
      ORDER BY pct_of_int4_max DESC
      `,
      ['schema', 'table', 'column', 'sequence', 'last_value', 'pct_of_int4_max'],
    )

    // 15. Bloat estimate (pgstattuple-free approximation via dead tuples + size)
    await section(
      client,
      lines,
      '15. Table bloat proxy (dead tuples + size; pgstattuple-free)',
      `
      SELECT
        schemaname AS schema,
        relname AS table,
        pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
        n_live_tup,
        n_dead_tup,
        CASE
          WHEN n_live_tup + n_dead_tup = 0 THEN 0
          ELSE ROUND(100.0 * n_dead_tup / (n_live_tup + n_dead_tup), 2)
        END AS dead_pct,
        last_autovacuum
      FROM pg_stat_user_tables
      WHERE n_dead_tup > 1000
         OR (
           n_live_tup > 0
           AND n_dead_tup::float / GREATEST(n_live_tup, 1) > 0.1
         )
      ORDER BY n_dead_tup DESC
      LIMIT 40
      `,
      ['schema', 'table', 'total_size', 'n_live_tup', 'n_dead_tup', 'dead_pct', 'last_autovacuum'],
    )
    await section(
      client,
      lines,
      '15b. Index bloat proxy (large indexes with zero or near-zero scans)',
      `
      SELECT
        schemaname AS schema,
        relname AS table,
        indexrelname AS index,
        pg_size_pretty(pg_relation_size(indexrelid)) AS index_size,
        idx_scan,
        idx_tup_read,
        idx_tup_fetch
      FROM pg_stat_user_indexes
      WHERE pg_relation_size(indexrelid) > 1024 * 1024
        AND idx_scan < 10
      ORDER BY pg_relation_size(indexrelid) DESC
      LIMIT 40
      `,
      ['schema', 'table', 'index', 'index_size', 'idx_scan', 'idx_tup_read', 'idx_tup_fetch'],
    )

    lines.push('---')
    lines.push('_End of report. Numbers and object names only — no row payloads._')
    lines.push('')
  } finally {
    await client.end().catch(() => {})
  }

  const outDir = join(__dirname, '..', '..', 'docs', 'db-health')
  mkdirSync(outDir, { recursive: true })
  const outFile = join(outDir, `report-${stampLocal()}.md`)
  writeFileSync(outFile, lines.join('\n'), 'utf8')
  console.log(`db-health: wrote ${outFile}`)
}

main().catch((e) => {
  const msg = e instanceof Error ? e.message : String(e)
  console.error('db-health failed:', msg)
  process.exit(1)
})
