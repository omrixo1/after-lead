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
  testPathIgnorePatterns: [
    '/node_modules/',
    ...(process.env.VERIFY_QUICK === '1' ? ['\\.e2e\\.spec\\.ts$'] : []),
  ],
  /** Avant tout import PrismaClient / Nest */
  setupFiles: ['<rootDir>/../jest.setup-env.js'],
  /** One cloned schema per worker (`jest_1` …) so e2e suites can run in parallel. */
  globalSetup: '<rootDir>/../jest.global-setup.cjs',
  /**
   * Recycle a worker between files once it holds 1 GB, so Nest+ts-jest e2e
   * heaps cannot accumulate toward the V8 cap. CI runs 2 workers (2 vCPU).
   */
  maxWorkers: process.env.JEST_MAX_WORKERS || (process.env.CI ? 2 : 4),
  workerIdleMemoryLimit: process.env.JEST_WORKER_IDLE_MEMORY_LIMIT || '1GB',
}
