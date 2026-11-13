/**
 * Jest-only stand-in for `@prisma/client` (jest.config.js moduleNameMapper).
 * Registers every PrismaClient of the test file (PrismaService extends it too) so
 * jest.environment.js disconnects them after the file, even if its afterAll never ran.
 */
'use strict'

const prisma = require('@prisma/client/default')

class TrackedPrismaClient extends prisma.PrismaClient {
  constructor(...args) {
    super(...args)
    globalThis.__openPrismaClients?.add(this)
  }
}

module.exports = { ...prisma, PrismaClient: TrackedPrismaClient }
