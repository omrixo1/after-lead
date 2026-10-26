import { BadRequestException, HttpException } from '@nestjs/common'
import { BugReportAttachmentKind } from '@prisma/client'

import { BugReportsService } from './bug-reports.service'

function makeService(prismaOverrides: Record<string, unknown> = {}) {
  const prisma = {
    bugReport: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({
        id: 'br1',
        ref: 'BUG-0001',
        status: 'NEW',
        createdAt: new Date(),
        attachments: [],
      }),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    bugReportSeq: {
      upsert: jest.fn(),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 1, value: 1 }),
    },
    bugReportNote: { create: jest.fn() },
    aiErrorEvent: { findMany: jest.fn().mockResolvedValue([]) },
    inAppNotification: { create: jest.fn() },
    user: { findUnique: jest.fn(), findFirst: jest.fn() },
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        bugReportSeq: {
          upsert: jest.fn(),
          findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 1, value: 1 }),
        },
      }),
    ),
    ...prismaOverrides,
  }
  const storage = {
    putPrivate: jest.fn().mockResolvedValue({ storageKey: 'k', sizeBytes: 10 }),
    signedUrl: jest.fn().mockReturnValue('/signed'),
    verifySigned: jest.fn().mockReturnValue(true),
    openStream: jest.fn(),
  }
  const audit = { record: jest.fn().mockResolvedValue(undefined) }
  const notifications = {
    notifyPlatformAdmins: jest.fn().mockResolvedValue({ created: 1 }),
    notifyUser: jest.fn().mockResolvedValue({ created: 1 }),
  }
  const config = { get: jest.fn().mockReturnValue(undefined) }

  const svc = new BugReportsService(
    prisma as never,
    storage as never,
    audit as never,
    notifications as never,
    config as never,
  )
  return { svc, prisma, storage, audit, notifications }
}

describe('BugReportsService', () => {
  it('rate-limits to 10 reports per hour per user', async () => {
    const { svc, prisma } = makeService()
    prisma.bugReport.count.mockResolvedValue(10)
    await expect(svc.assertRateLimit('u1')).rejects.toBeInstanceOf(HttpException)
  })

  it('rejects oversized image attachments', async () => {
    const { svc } = makeService()
    await expect(
      svc.create({
        userId: 'u1',
        tenantId: 't1',
        description: 'bug',
        sourceApp: 'app',
        files: [
          {
            kind: BugReportAttachmentKind.EXTRA,
            fileName: 'big.png',
            mimeType: 'image/png',
            buffer: Buffer.alloc(9 * 1024 * 1024),
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('rejects more than 5 extra attachments', async () => {
    const { svc } = makeService()
    const files = Array.from({ length: 6 }, (_, i) => ({
      kind: BugReportAttachmentKind.EXTRA,
      fileName: `a${i}.png`,
      mimeType: 'image/png',
      buffer: Buffer.from('x'),
    }))
    await expect(
      svc.create({
        userId: 'u1',
        tenantId: 't1',
        description: 'bug',
        sourceApp: 'app',
        files,
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('creates a report with sanitized context and stores files', async () => {
    const { svc, prisma, storage, audit, notifications } = makeService()
    const result = await svc.create({
      userId: 'u1',
      tenantId: 't1',
      description: 'Bouton cassé',
      sourceApp: 'app',
      contextRaw: {
        url: '/app/orders',
        token: 'secret',
        apiCalls: [{ method: 'GET', path: '/orders', status: 200, requestId: 'r1' }],
      },
      files: [
        {
          kind: BugReportAttachmentKind.SCREENSHOT,
          fileName: 'shot.png',
          mimeType: 'image/png',
          buffer: Buffer.from('png'),
        },
      ],
    })

    expect(result.ref).toBe('BUG-0001')
    expect(storage.putPrivate).toHaveBeenCalled()
    expect(prisma.bugReport.create).toHaveBeenCalled()
    const createArg = prisma.bugReport.create.mock.calls[0][0]
    expect(createArg.data.contextJson).not.toHaveProperty('token')
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'BUG_REPORT_CREATED' }),
    )
    expect(notifications.notifyPlatformAdmins).toHaveBeenCalled()
  })
})
