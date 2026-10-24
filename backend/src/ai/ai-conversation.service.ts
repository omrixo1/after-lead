import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { AiMessageRole, Prisma } from '@prisma/client'

import { CredentialsCryptoService } from '../apps/core/credentials-crypto'
import { PrismaService } from '../prisma/prisma.service'
import type { AiEntityChip } from './ai-tools.service'

@Injectable()
export class AiConversationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialsCryptoService,
  ) {}

  private enc(text: string): string {
    return this.crypto.encryptUtf8(text)
  }

  private dec(stored: string): string {
    return this.crypto.decryptUtf8(stored)
  }

  async list(tenantId: string, userId: string) {
    const rows = await this.prisma.aiConversation.findMany({
      where: { tenantId, userId },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      select: { id: true, titleEnc: true, createdAt: true, updatedAt: true },
    })
    return rows.map((r) => ({
      id: r.id,
      title: this.safeDec(r.titleEnc) || 'Nouvelle conversation',
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }))
  }

  async create(tenantId: string, userId: string, title = 'Nouvelle conversation') {
    const row = await this.prisma.aiConversation.create({
      data: {
        tenantId,
        userId,
        titleEnc: this.enc(title),
      },
    })
    return {
      id: row.id,
      title,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      messages: [] as Array<{
        id: string
        role: string
        content: string
        entities: AiEntityChip[] | null
        feedback: number | null
        createdAt: Date
      }>,
    }
  }

  async get(tenantId: string, userId: string, id: string) {
    const row = await this.prisma.aiConversation.findFirst({
      where: { id, tenantId, userId },
      include: {
        messages: { orderBy: { createdAt: 'asc' }, take: 200 },
      },
    })
    if (!row) throw new NotFoundException('Conversation introuvable')
    return {
      id: row.id,
      title: this.safeDec(row.titleEnc) || 'Nouvelle conversation',
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      messages: row.messages
        .filter((m) => m.role === 'USER' || m.role === 'ASSISTANT')
        .map((m) => ({
          id: m.id,
          role: m.role === 'USER' ? 'user' : 'assistant',
          content: this.safeDec(m.contentEnc),
          entities: (m.entities as AiEntityChip[] | null) ?? null,
          feedback: m.feedback,
          createdAt: m.createdAt,
        })),
    }
  }

  async rename(tenantId: string, userId: string, id: string, title: string) {
    await this.requireOwned(tenantId, userId, id)
    await this.prisma.aiConversation.update({
      where: { id },
      data: { titleEnc: this.enc(title.trim().slice(0, 120) || 'Nouvelle conversation') },
    })
    return { id, title: title.trim().slice(0, 120) }
  }

  async remove(tenantId: string, userId: string, id: string) {
    await this.requireOwned(tenantId, userId, id)
    await this.prisma.aiConversation.delete({ where: { id } })
    return { ok: true }
  }

  async appendMessage(args: {
    conversationId: string
    tenantId: string
    userId: string
    role: AiMessageRole
    content: string
    entities?: AiEntityChip[] | null
  }) {
    const msg = await this.prisma.aiMessage.create({
      data: {
        conversationId: args.conversationId,
        tenantId: args.tenantId,
        userId: args.userId,
        role: args.role,
        contentEnc: this.enc(args.content),
        entities: args.entities
          ? (args.entities as unknown as Prisma.InputJsonValue)
          : undefined,
      },
    })
    await this.prisma.aiConversation.update({
      where: { id: args.conversationId },
      data: { updatedAt: new Date() },
    })
    return msg
  }

  async setFeedback(
    tenantId: string,
    userId: string,
    messageId: string,
    feedback: 1 | -1 | null,
  ) {
    const msg = await this.prisma.aiMessage.findFirst({
      where: { id: messageId, tenantId, userId },
    })
    if (!msg) throw new NotFoundException('Message introuvable')
    await this.prisma.aiMessage.update({
      where: { id: messageId },
      data: { feedback },
    })
    return { id: messageId, feedback }
  }

  async requireOwned(tenantId: string, userId: string, id: string) {
    const row = await this.prisma.aiConversation.findFirst({
      where: { id, tenantId, userId },
      select: { id: true },
    })
    if (!row) throw new ForbiddenException('Conversation inaccessible')
    return row
  }

  private safeDec(stored: string): string {
    try {
      return this.dec(stored)
    } catch {
      return ''
    }
  }
}
