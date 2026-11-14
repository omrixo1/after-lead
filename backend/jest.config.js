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
  globalSetup: '<rootDir>/../jest.global-setup.js',
  /** Suites run serially: the "test" schema shares the Supabase pooler with prod (afterlead_test role is capped at 5 connections). */
  maxWorkers: 1,
}
