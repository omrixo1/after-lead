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
  /** Avant tout import PrismaClient / Nest */
  setupFiles: ['<rootDir>/../jest.setup-env.js'],
  /** Les suites e2e partagent afterlead_test : au-delà, elles se marchent dessus. */
  maxWorkers: 2,
}
