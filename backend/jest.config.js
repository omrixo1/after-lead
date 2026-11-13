const { isLocalHost, parseDb } = require('./scripts/lib/assert-test-db.cjs')

const remoteDb = !isLocalHost(parseDb(process.env.DATABASE_URL).host)

/** @type {import('jest').Config} */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.ts$': 'ts-jest',
  },
  collectCoverageFrom: ['**/*.(t|j)s'],
  coverageDirectory: '../coverage',
  testEnvironment: 'node',
  /** Before any PrismaClient / Nest import */
  setupFiles: ['<rootDir>/../jest.setup-env.js'],
  globalSetup: '<rootDir>/../jest.global-setup.js',
  /**
   * Suites share the `test` schema. On Supabase they run one at a time so the shared
   * pooler (also used by prod) never sees more than a couple of test connections.
   */
  maxWorkers: remoteDb ? 1 : 2,
  /** Each query on a remote DB pays a network round trip (specs with their own timeout keep it). */
  testTimeout: remoteDb ? 60_000 : 5_000,
}
