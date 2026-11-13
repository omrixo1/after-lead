/**
 * Jest environment for the backend suites.
 *
 * - Every PrismaClient created by a test file (spec clients, Nest PrismaService and its
 *   session client) is registered by jest.setup-env.js and disconnected here after the
 *   file, even when the file's own afterAll never ran (beforeAll timeout, crash).
 * - Remote test DB (Supabase): after the first connection rejection, every following
 *   suite fails without connecting. Repeated rejected logins get the IP banned by Supabase.
 */
'use strict'

const { TestEnvironment } = require('jest-environment-node')
const { isLocalHost, parseDb } = require('./scripts/lib/assert-test-db.cjs')

const DISCONNECT_TIMEOUT_MS = 5_000

/** Server refused or dropped the connection (not slow queries / local pool waits). */
const CONNECTION_REJECTED =
  /P1001|P1017|Can't reach database server|too many connections|remaining connection slots|Max client connections|EMAXCONN|Circuit breaker|password authentication failed|Tenant or user not found|Server has closed the connection/i

/** Shared by every suite of the run (suites run in band on a remote DB). */
let trippedBy = null

class BackendTestEnvironment extends TestEnvironment {
  constructor(config, context) {
    super(config, context)
    this.testPath = context.testPath
    this.remoteDb = !isLocalHost(parseDb(process.env.DATABASE_URL).host)
  }

  async setup() {
    await super.setup()
    this.global.__openPrismaClients = new Set()
    if (this.remoteDb && trippedBy) {
      throw new Error(
        `[test-db] skipped: an earlier suite hit a connection rejection on the remote test DB ` +
          `(${trippedBy.suite}: ${trippedBy.message}). Fix the cause before re-running (Supabase bans IPs after repeated rejections).`,
      )
    }
  }

  async handleTestEvent(event) {
    if (!this.remoteDb || trippedBy) return
    if (event.name !== 'test_fn_failure' && event.name !== 'hook_failure') return
    const message = String(event.error?.message ?? event.error ?? '')
    if (CONNECTION_REJECTED.test(message)) {
      trippedBy = { suite: this.testPath ?? 'unknown suite', message: message.split('\n')[0].slice(0, 200) }
    }
  }

  async teardown() {
    const open = this.global.__openPrismaClients
    if (open && open.size) {
      await Promise.all(
        [...open].map((client) =>
          Promise.race([
            client.$disconnect().catch(() => undefined),
            new Promise((resolve) => setTimeout(resolve, DISCONNECT_TIMEOUT_MS).unref()),
          ]),
        ),
      )
      open.clear()
    }
    await super.teardown()
  }
}

module.exports = BackendTestEnvironment
