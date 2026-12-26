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
   * Private-repo GitHub runners are 2 vCPU / 7.7 GB. Nest+ts-jest workers grow
   * past the default ~2 GB V8 heap. CI uses one worker (see verify.yml) and
   * recycles it between files before that heap fills again.
   */
  maxWorkers: process.env.JEST_MAX_WORKERS || (process.env.CI ? 1 : 4),
  ...(process.env.JEST_WORKER_IDLE_MEMORY_LIMIT || process.env.CI
    ? { workerIdleMemoryLimit: process.env.JEST_WORKER_IDLE_MEMORY_LIMIT || '1536MB' }
    : {}),
}
