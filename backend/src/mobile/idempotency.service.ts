import { createHash } from 'crypto'

import { Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'

const TTL_MS = 24 * 60 * 60 * 1000

@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  hashBody(body: unknown): string {
    return createHash('sha256').update(JSON.stringify(body ?? null)).digest('hex')
  }

  async getCached(args: {
    tenantId: string
    userId: string
    key: string
  }): Promise<{ statusCode: number; responseJson: unknown } | null> {
    const row = await this.prisma.apiIdempotencyRecord.findUnique({
      where: {
        tenantId_userId_key: {
          tenantId: args.tenantId,
          userId: args.userId,
          key: args.key,
        },
      },
    })
    if (!row) return null
    if (row.expiresAt.getTime() < Date.now()) {
      await this.prisma.apiIdempotencyRecord.delete({ where: { id: row.id } }).catch(() => undefined)
      return null
    }
    return { statusCode: row.statusCode, responseJson: row.responseJson }
  }

  async save(args: {
    tenantId: string
    userId: string
    key: string
    method: string
    path: string
    requestHash?: string
    statusCode: number
    responseJson: unknown
  }): Promise<void> {
    const expiresAt = new Date(Date.now() + TTL_MS)
    await this.prisma.apiIdempotencyRecord.upsert({
      where: {
        tenantId_userId_key: {
          tenantId: args.tenantId,
          userId: args.userId,
          key: args.key,
        },
      },
      create: {
        tenantId: args.tenantId,
        userId: args.userId,
        key: args.key,
        method: args.method,
        path: args.path,
        requestHash: args.requestHash,
        statusCode: args.statusCode,
        responseJson: args.responseJson as object,
        expiresAt,
      },
      update: {
        statusCode: args.statusCode,
        responseJson: args.responseJson as object,
        requestHash: args.requestHash,
        expiresAt,
      },
    })
  }
}
