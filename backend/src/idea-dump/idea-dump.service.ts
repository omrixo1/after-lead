import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { randomUUID } from 'crypto'
import { extname } from 'path'
import type { Readable } from 'stream'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { PrismaService } from '../prisma/prisma.service'

import {
  IDEA_DUMP_TRASH_PURGE_BATCH_SIZE,
  IDEA_DUMP_TRASH_RETENTION_DAYS,
} from './idea-dump.constants'
import {
  IDEA_NOTE_COLORS,
  type CreateIdeaDumpFolderDto,
  type CreateIdeaDumpNoteDto,
  type IdeaNoteColorDto,
  type ImportIdeaDumpWorkspaceDto,
  type UpdateIdeaDumpFolderDto,
  type UpdateIdeaDumpNoteDto,
} from './dto/idea-dump.dto'

const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic'])
const MAX_IMAGE_BYTES = 4 * 1024 * 1024
const DATA_URL_IMG_RE =
  /<img\b([^>]*?)\ssrc=["'](data:image\/[a-zA-Z0-9+.-]+;base64,[^"']+)["']([^>]*)>/gi
const IDEA_DUMP_ASSET_ID_RE =
  /\/idea-dump\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/content/gi

export type IdeaDumpFolderDto = {
  id: string
  name: string
  color: IdeaNoteColorDto
  createdAt: string
  updatedAt: string
}

export type IdeaDumpNoteDto = {
  id: string
  body: string
  color: IdeaNoteColorDto
  folderId: string | null
  reminderAt: string | null
  pinned: boolean
  createdAt: string
  updatedAt: string
}

export type IdeaDumpWorkspaceDto = {
  folders: IdeaDumpFolderDto[]
  notes: IdeaDumpNoteDto[]
}

export type IdeaDumpTrashMetaDto = {
  deletedAt: string
  purgeAt: string
  daysRemaining: number
}

export type IdeaDumpTrashFolderDto = IdeaDumpFolderDto &
  IdeaDumpTrashMetaDto & {
    noteCount: number
  }

export type IdeaDumpTrashNoteDto = IdeaDumpNoteDto & IdeaDumpTrashMetaDto

export type IdeaDumpTrashDto = {
  retentionDays: number
  folders: IdeaDumpTrashFolderDto[]
  notes: IdeaDumpTrashNoteDto[]
  /** Somme des images (assets) liées aux notes en corbeille. */
  totalSizeBytes: number
}

export type IdeaDumpStorageDto = {
  usedBytes: number
}

export type IdeaDumpImageUploadDto = {
  id: string
  url: string
  mime: string
}

function safeImageExt(originalname: string | undefined): string {
  const e = (originalname && extname(originalname).toLowerCase()) || ''
  return ALLOWED_EXT.has(e) ? e : '.jpg'
}

function parseReminder(iso: string | null | undefined): Date | null {
  if (iso == null || iso === '') return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestException('Date de rappel invalide.')
  }
  return d
}

@Injectable()
export class IdeaDumpService {
  private readonly logger = new Logger(IdeaDumpService.name)
  private readonly s3: S3Client | null
  private readonly bucket: string | null
  private readonly publicBaseUrl: string | null

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    const ak = this.envStr('AWS_ACCESS_KEY_ID')
    const sk = this.envStr('AWS_SECRET_ACCESS_KEY')
    const region = this.envStr('AWS_REGION') || 'eu-north-1'
    this.bucket = this.envStr('AWS_BUCKET_NAME') || null
    this.publicBaseUrl =
      this.envStr('AWS_S3_PUBLIC_BASE_URL')?.replace(/\/+$/, '') || null

    if (ak && sk && this.bucket) {
      this.s3 = new S3Client({
        region,
        credentials: { accessKeyId: ak, secretAccessKey: sk },
      })
      this.logger.log(`S3 Idea Dump : bucket=${this.bucket} region=${region}`)
    } else {
      this.s3 = null
    }
  }

  private envStr(key: string): string | undefined {
    const v = this.config.get<string>(key) ?? process.env[key]
    if (v == null) return undefined
    const t = String(v).trim()
    return t === '' ? undefined : t
  }

  private requireS3ForUpload(): { client: S3Client; bucket: string } {
    if (!this.s3 || !this.bucket) {
      throw new BadRequestException(
        'Téléversement indisponible : configurez AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION et AWS_BUCKET_NAME.',
      )
    }
    return { client: this.s3, bucket: this.bucket }
  }

  private s3ObjectKey(tenantId: string, userId: string, originalname?: string): string {
    const ext = safeImageExt(originalname)
    return `idea-dump/${tenantId}/${userId}/${randomUUID()}${ext}`
  }

  private publicAssetUrl(key: string): string | null {
    if (!this.publicBaseUrl) return null
    return `${this.publicBaseUrl}/${key}`
  }

  private assetContentPath(assetId: string): string {
    return `/idea-dump/assets/${assetId}/content`
  }

  private resolveAssetUrl(assetId: string, s3Key: string): string {
    return this.publicAssetUrl(s3Key) ?? this.assetContentPath(assetId)
  }

  private assertOwner(userId: string, ownerId: string): void {
    if (userId !== ownerId) {
      throw new ForbiddenException('Accès refusé.')
    }
  }

  private activeUserScope(tenantId: string, userId: string) {
    return { tenantId, userId, deletedAt: null as Date | null }
  }

  private trashMeta(deletedAt: Date): IdeaDumpTrashMetaDto {
    const purgeAt = new Date(deletedAt)
    purgeAt.setUTCDate(purgeAt.getUTCDate() + IDEA_DUMP_TRASH_RETENTION_DAYS)
    const msLeft = purgeAt.getTime() - Date.now()
    const daysRemaining = Math.max(0, Math.ceil(msLeft / 86_400_000))
    return {
      deletedAt: deletedAt.toISOString(),
      purgeAt: purgeAt.toISOString(),
      daysRemaining,
    }
  }

  private async assertFolderInScope(
    tenantId: string,
    userId: string,
    folderId: string | null | undefined,
  ): Promise<void> {
    if (!folderId) return
    const folder = await this.prisma.ideaDumpFolder.findFirst({
      where: { id: folderId, ...this.activeUserScope(tenantId, userId) },
    })
    if (!folder) {
      throw new BadRequestException('Dossier introuvable.')
    }
  }

  async getStorageUsedBytes(tenantId: string, userId: string): Promise<number> {
    const agg = await this.prisma.ideaDumpAsset.aggregate({
      where: { tenantId, userId },
      _sum: { sizeBytes: true },
    })
    return Math.max(0, agg._sum.sizeBytes ?? 0)
  }

  async getWorkspace(tenantId: string, userId: string): Promise<IdeaDumpWorkspaceDto> {
    const scope = this.activeUserScope(tenantId, userId)
    const [folders, notes] = await Promise.all([
      this.prisma.ideaDumpFolder.findMany({
        where: scope,
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.ideaDumpNote.findMany({
        where: scope,
        orderBy: { updatedAt: 'desc' },
      }),
    ])
    return {
      folders: folders.map((f) => this.serializeFolder(f)),
      notes: notes.map((n) => this.serializeNote(n)),
    }
  }

  async importWorkspace(
    tenantId: string,
    userId: string,
    dto: ImportIdeaDumpWorkspaceDto,
  ): Promise<IdeaDumpWorkspaceDto> {
    const existing = await this.prisma.ideaDumpNote.count({
      where: this.activeUserScope(tenantId, userId),
    })
    if (existing > 0) {
      return this.getWorkspace(tenantId, userId)
    }

    await this.prisma.$transaction(async (tx) => {
      for (const f of dto.folders) {
        await tx.ideaDumpFolder.upsert({
          where: { id: f.id },
          create: {
            id: f.id,
            tenantId,
            userId,
            name: f.name.trim(),
            color: f.color,
            createdAt: new Date(f.createdAt),
            updatedAt: new Date(f.updatedAt),
          },
          update: {
            name: f.name.trim(),
            color: f.color,
            updatedAt: new Date(f.updatedAt),
          },
        })
      }
      for (const n of dto.notes) {
        const body = await this.processNoteBodyHtml(tenantId, userId, n.id, n.body)
        await tx.ideaDumpNote.upsert({
          where: { id: n.id },
          create: {
            id: n.id,
            tenantId,
            userId,
            folderId: n.folderId ?? null,
            body,
            color: n.color,
            reminderAt: parseReminder(n.reminderAt),
            pinned: n.pinned ?? false,
            createdAt: new Date(n.createdAt),
            updatedAt: new Date(n.updatedAt),
          },
          update: {
            folderId: n.folderId ?? null,
            body,
            color: n.color,
            reminderAt: parseReminder(n.reminderAt),
            pinned: n.pinned ?? false,
            updatedAt: new Date(n.updatedAt),
          },
        })
      }
    })

    return this.getWorkspace(tenantId, userId)
  }

  async getTrash(tenantId: string, userId: string): Promise<IdeaDumpTrashDto> {
    const [folders, notes] = await Promise.all([
      this.prisma.ideaDumpFolder.findMany({
        where: { tenantId, userId, deletedAt: { not: null } },
        orderBy: { deletedAt: 'desc' },
      }),
      this.prisma.ideaDumpNote.findMany({
        where: { tenantId, userId, deletedAt: { not: null } },
        orderBy: { deletedAt: 'desc' },
      }),
    ])

    const noteCountByFolder = new Map<string, number>()
    for (const note of notes) {
      if (!note.folderId) continue
      noteCountByFolder.set(note.folderId, (noteCountByFolder.get(note.folderId) ?? 0) + 1)
    }

    const trashedNoteIds = notes.map((n) => n.id)
    let totalSizeBytes = 0
    if (trashedNoteIds.length > 0) {
      const agg = await this.prisma.ideaDumpAsset.aggregate({
        where: { tenantId, userId, noteId: { in: trashedNoteIds } },
        _sum: { sizeBytes: true },
      })
      totalSizeBytes = Math.max(0, agg._sum.sizeBytes ?? 0)
    }

    return {
      retentionDays: IDEA_DUMP_TRASH_RETENTION_DAYS,
      folders: folders.map((f) => ({
        ...this.serializeFolder(f),
        ...this.trashMeta(f.deletedAt!),
        noteCount: noteCountByFolder.get(f.id) ?? 0,
      })),
      notes: notes.map((n) => ({
        ...this.serializeNote(n),
        ...this.trashMeta(n.deletedAt!),
      })),
      totalSizeBytes,
    }
  }

  async createFolder(
    tenantId: string,
    userId: string,
    dto: CreateIdeaDumpFolderDto,
  ): Promise<IdeaDumpFolderDto> {
    const row = await this.prisma.ideaDumpFolder.create({
      data: {
        tenantId,
        userId,
        name: dto.name.trim(),
        color: dto.color,
      },
    })
    return this.serializeFolder(row)
  }

  async updateFolder(
    tenantId: string,
    userId: string,
    id: string,
    dto: UpdateIdeaDumpFolderDto,
  ): Promise<IdeaDumpFolderDto> {
    const existing = await this.prisma.ideaDumpFolder.findFirst({
      where: { id, ...this.activeUserScope(tenantId, userId) },
    })
    if (!existing) throw new NotFoundException('Dossier introuvable.')

    const row = await this.prisma.ideaDumpFolder.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.color !== undefined ? { color: dto.color } : {}),
      },
    })
    return this.serializeFolder(row)
  }

  async removeFolder(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.ideaDumpFolder.findFirst({
      where: { id, ...this.activeUserScope(tenantId, userId) },
    })
    if (!existing) throw new NotFoundException('Dossier introuvable.')

    const now = new Date()
    await this.prisma.$transaction([
      this.prisma.ideaDumpNote.updateMany({
        where: { folderId: id, tenantId, userId, deletedAt: null },
        data: { deletedAt: now },
      }),
      this.prisma.ideaDumpFolder.update({
        where: { id },
        data: { deletedAt: now },
      }),
    ])
    return { ok: true as const, deletedAt: now.toISOString() }
  }

  async restoreFolder(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.ideaDumpFolder.findFirst({
      where: { id, tenantId, userId, deletedAt: { not: null } },
    })
    if (!existing) throw new NotFoundException('Élément introuvable dans la corbeille.')

    await this.prisma.$transaction([
      this.prisma.ideaDumpNote.updateMany({
        where: { folderId: id, tenantId, userId, deletedAt: { not: null } },
        data: { deletedAt: null },
      }),
      this.prisma.ideaDumpFolder.update({
        where: { id },
        data: { deletedAt: null },
      }),
    ])
    return { ok: true as const }
  }

  async purgeFolderPermanently(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.ideaDumpFolder.findFirst({
      where: { id, tenantId, userId, deletedAt: { not: null } },
    })
    if (!existing) throw new NotFoundException('Élément introuvable dans la corbeille.')

    const notes = await this.prisma.ideaDumpNote.findMany({
      where: { folderId: id, tenantId, userId },
      select: { id: true, body: true },
    })

    const assetIds = new Set<string>()
    for (const note of notes) {
      for (const assetId of await this.collectNoteAssetIds(
        tenantId,
        userId,
        note.id,
        note.body,
      )) {
        assetIds.add(assetId)
      }
    }
    await this.deleteAssetsByIds(tenantId, userId, [...assetIds])

    await this.prisma.$transaction([
      this.prisma.ideaDumpNote.deleteMany({ where: { folderId: id, tenantId, userId } }),
      this.prisma.ideaDumpFolder.delete({ where: { id } }),
    ])
    return { ok: true as const }
  }

  async createNote(
    tenantId: string,
    userId: string,
    dto: CreateIdeaDumpNoteDto,
  ): Promise<IdeaDumpNoteDto> {
    await this.assertFolderInScope(tenantId, userId, dto.folderId)
    const id = randomUUID()
    const body = await this.processNoteBodyHtml(tenantId, userId, id, dto.body)
    const row = await this.prisma.ideaDumpNote.create({
      data: {
        id,
        tenantId,
        userId,
        folderId: dto.folderId ?? null,
        body,
        color: dto.color,
        reminderAt: parseReminder(dto.reminderAt),
        pinned: dto.pinned ?? false,
      },
    })
    await this.reconcileNoteAssets(tenantId, userId, id, body)
    return this.serializeNote(row)
  }

  async updateNote(
    tenantId: string,
    userId: string,
    id: string,
    dto: UpdateIdeaDumpNoteDto,
  ): Promise<IdeaDumpNoteDto> {
    const existing = await this.prisma.ideaDumpNote.findFirst({
      where: { id, ...this.activeUserScope(tenantId, userId) },
    })
    if (!existing) throw new NotFoundException('Note introuvable.')

    if (dto.folderId !== undefined) {
      await this.assertFolderInScope(tenantId, userId, dto.folderId)
    }

    const nextBody =
      dto.body !== undefined
        ? await this.processNoteBodyHtml(tenantId, userId, id, dto.body)
        : existing.body

    const row = await this.prisma.ideaDumpNote.update({
      where: { id },
      data: {
        ...(dto.body !== undefined ? { body: nextBody } : {}),
        ...(dto.color !== undefined ? { color: dto.color } : {}),
        ...(dto.folderId !== undefined ? { folderId: dto.folderId } : {}),
        ...(dto.reminderAt !== undefined
          ? { reminderAt: parseReminder(dto.reminderAt) }
          : {}),
        ...(dto.pinned !== undefined ? { pinned: dto.pinned } : {}),
      },
    })
    if (dto.body !== undefined) {
      await this.reconcileNoteAssets(tenantId, userId, id, nextBody)
    }
    return this.serializeNote(row)
  }

  async removeNote(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.ideaDumpNote.findFirst({
      where: { id, ...this.activeUserScope(tenantId, userId) },
    })
    if (!existing) throw new NotFoundException('Note introuvable.')

    const now = new Date()
    await this.prisma.ideaDumpNote.update({
      where: { id },
      data: { deletedAt: now },
    })
    return { ok: true as const, deletedAt: now.toISOString() }
  }

  async restoreNote(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.ideaDumpNote.findFirst({
      where: { id, tenantId, userId, deletedAt: { not: null } },
    })
    if (!existing) throw new NotFoundException('Élément introuvable dans la corbeille.')

    if (existing.folderId) {
      const folder = await this.prisma.ideaDumpFolder.findFirst({
        where: { id: existing.folderId, tenantId, userId },
      })
      if (folder?.deletedAt) {
        throw new BadRequestException(
          'Restaurez d’abord le dossier parent depuis la corbeille.',
        )
      }
    }

    await this.prisma.ideaDumpNote.update({
      where: { id },
      data: { deletedAt: null },
    })
    return { ok: true as const }
  }

  async purgeNotePermanently(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.ideaDumpNote.findFirst({
      where: { id, tenantId, userId, deletedAt: { not: null } },
    })
    if (!existing) throw new NotFoundException('Élément introuvable dans la corbeille.')

    const assetIds = await this.collectNoteAssetIds(tenantId, userId, id, existing.body)
    await this.deleteAssetsByIds(tenantId, userId, assetIds)
    await this.prisma.ideaDumpNote.delete({ where: { id } })
    return { ok: true as const }
  }

  /** Purge globale des notes/dossiers expirés (cron). */
  async purgeExpiredTrash(): Promise<{ notesPurged: number; foldersPurged: number }> {
    const cutoff = new Date()
    cutoff.setUTCDate(cutoff.getUTCDate() - IDEA_DUMP_TRASH_RETENTION_DAYS)

    let notesPurged = 0
    let foldersPurged = 0

    for (;;) {
      const batch = await this.prisma.ideaDumpNote.findMany({
        where: { deletedAt: { not: null, lt: cutoff } },
        select: { id: true, tenantId: true, userId: true, body: true },
        take: IDEA_DUMP_TRASH_PURGE_BATCH_SIZE,
        orderBy: { deletedAt: 'asc' },
      })
      if (!batch.length) break

      for (const note of batch) {
        const assetIds = await this.collectNoteAssetIds(
          note.tenantId,
          note.userId,
          note.id,
          note.body,
        )
        await this.deleteAssetsByIds(note.tenantId, note.userId, assetIds)
        await this.prisma.ideaDumpNote.delete({ where: { id: note.id } })
        notesPurged += 1
      }
    }

    for (;;) {
      const batch = await this.prisma.ideaDumpFolder.findMany({
        where: { deletedAt: { not: null, lt: cutoff } },
        select: { id: true, tenantId: true, userId: true },
        take: IDEA_DUMP_TRASH_PURGE_BATCH_SIZE,
        orderBy: { deletedAt: 'asc' },
      })
      if (!batch.length) break

      for (const folder of batch) {
        await this.purgeFolderPermanently(folder.tenantId, folder.userId, folder.id)
        foldersPurged += 1
      }
    }

    return { notesPurged, foldersPurged }
  }

  async removeAsset(tenantId: string, userId: string, assetId: string) {
    const row = await this.prisma.ideaDumpAsset.findFirst({
      where: { id: assetId, tenantId, userId },
    })
    if (!row) throw new NotFoundException('Image introuvable.')
    await this.deleteS3Key(row.s3Key)
    await this.prisma.ideaDumpAsset.delete({ where: { id: row.id } })
    return { ok: true as const }
  }

  async uploadImage(
    tenantId: string,
    userId: string,
    file: Express.Multer.File,
    noteId?: string | null,
  ): Promise<IdeaDumpImageUploadDto> {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Fichier image requis.')
    }
    if (!file.mimetype.startsWith('image/')) {
      throw new BadRequestException('Le fichier doit être une image.')
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Image trop volumineuse (max. 4 Mo).')
    }

    if (noteId) {
      const note = await this.prisma.ideaDumpNote.findFirst({
        where: { id: noteId, ...this.activeUserScope(tenantId, userId) },
      })
      if (!note) throw new NotFoundException('Note introuvable.')
    }

    const { client, bucket } = this.requireS3ForUpload()
    const key = this.s3ObjectKey(tenantId, userId, file.originalname)
    const assetId = randomUUID()

    try {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
          CacheControl: 'public, max-age=31536000',
        }),
      )
    } catch (e) {
      this.logger.error(`S3 PutObject Idea Dump échoué (${key})`, e as Error)
      throw new BadRequestException('Impossible d’envoyer l’image vers S3.')
    }

    const row = await this.prisma.ideaDumpAsset.create({
      data: {
        id: assetId,
        tenantId,
        userId,
        noteId: noteId ?? null,
        s3Key: key,
        mime: file.mimetype,
        sizeBytes: file.size,
      },
    })

    return {
      id: row.id,
      url: this.resolveAssetUrl(row.id, key),
      mime: row.mime,
    }
  }

  async getAssetStream(
    user: JwtPayloadUser,
    tenantId: string,
    assetId: string,
  ): Promise<{ stream: Readable; mime: string }> {
    const row = await this.prisma.ideaDumpAsset.findFirst({
      where: { id: assetId, tenantId },
    })
    if (!row) throw new NotFoundException('Image introuvable.')
    this.assertOwner(user.sub, row.userId)

    if (!this.s3 || !this.bucket) {
      throw new ServiceUnavailableException('Lecture S3 indisponible.')
    }

    const out = await this.s3.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: row.s3Key }),
    )
    const body = out.Body
    if (!body) throw new NotFoundException('Image vide sur S3.')
    return { stream: body as Readable, mime: row.mime }
  }

  private async processNoteBodyHtml(
    tenantId: string,
    userId: string,
    noteId: string,
    html: string,
  ): Promise<string> {
    if (!html.includes('data:image/')) return html

    const replacements: { from: string; to: string }[] = []
    let match: RegExpExecArray | null
    const re = new RegExp(DATA_URL_IMG_RE.source, DATA_URL_IMG_RE.flags)

    while ((match = re.exec(html)) !== null) {
      const full = match[0]
      const dataUrl = match[2]
      if (replacements.some((r) => r.from === full)) continue

      try {
        const uploaded = await this.uploadDataUrlImage(
          tenantId,
          userId,
          noteId,
          dataUrl,
        )
        const before = match[1] ?? ''
        const after = match[3] ?? ''
        const next = `<img${before} src="${uploaded.url}"${after}>`
        replacements.push({ from: full, to: next })
      } catch (e) {
        this.logger.warn('Échec upload image inline Idea Dump', e as Error)
      }
    }

    let out = html
    for (const { from, to } of replacements) {
      out = out.split(from).join(to)
    }
    return out
  }

  private async uploadDataUrlImage(
    tenantId: string,
    userId: string,
    noteId: string,
    dataUrl: string,
  ): Promise<IdeaDumpImageUploadDto> {
    const m = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl)
    if (!m) throw new BadRequestException('Data URL image invalide.')
    const mime = m[1]
    const buffer = Buffer.from(m[2], 'base64')
    if (buffer.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Image inline trop volumineuse.')
    }
    const ext =
      mime === 'image/png'
        ? '.png'
        : mime === 'image/webp'
          ? '.webp'
          : mime === 'image/gif'
            ? '.gif'
            : '.jpg'

    const file: Express.Multer.File = {
      fieldname: 'file',
      originalname: `inline${ext}`,
      encoding: '7bit',
      mimetype: mime,
      size: buffer.length,
      buffer,
      destination: '',
      filename: '',
      path: '',
      stream: null as unknown as Readable,
    }

    return this.uploadImage(tenantId, userId, file, noteId)
  }

  private extractAssetIdsFromHtml(html: string): Set<string> {
    const ids = new Set<string>()
    if (!html.includes('/idea-dump/assets/')) return ids
    const re = new RegExp(IDEA_DUMP_ASSET_ID_RE.source, IDEA_DUMP_ASSET_ID_RE.flags)
    let match: RegExpExecArray | null
    while ((match = re.exec(html)) !== null) {
      if (match[1]) ids.add(match[1])
    }
    return ids
  }

  private async collectNoteAssetIds(
    tenantId: string,
    userId: string,
    noteId: string,
    body: string,
  ): Promise<string[]> {
    const ids = this.extractAssetIdsFromHtml(body)
    const linked = await this.prisma.ideaDumpAsset.findMany({
      where: { noteId, tenantId, userId },
      select: { id: true },
    })
    for (const row of linked) ids.add(row.id)
    return [...ids]
  }

  private async deleteAssetsByIds(
    tenantId: string,
    userId: string,
    assetIds: string[],
  ): Promise<void> {
    if (!assetIds.length) return
    const rows = await this.prisma.ideaDumpAsset.findMany({
      where: { id: { in: assetIds }, tenantId, userId },
    })
    if (!rows.length) return
    await Promise.all(rows.map((row) => this.deleteS3Key(row.s3Key)))
    await this.prisma.ideaDumpAsset.deleteMany({
      where: { id: { in: rows.map((r) => r.id) }, tenantId, userId },
    })
  }

  /** Lie les assets référencés dans le HTML et supprime S3 + DB pour les orphelins. */
  private async reconcileNoteAssets(
    tenantId: string,
    userId: string,
    noteId: string,
    html: string,
  ): Promise<void> {
    const referenced = this.extractAssetIdsFromHtml(html)
    if (referenced.size > 0) {
      await this.prisma.ideaDumpAsset.updateMany({
        where: {
          id: { in: [...referenced] },
          tenantId,
          userId,
        },
        data: { noteId },
      })
    }

    const linked = await this.prisma.ideaDumpAsset.findMany({
      where: { noteId, tenantId, userId },
    })
    const orphanIds = linked.filter((row) => !referenced.has(row.id)).map((row) => row.id)
    await this.deleteAssetsByIds(tenantId, userId, orphanIds)
  }

  private async deleteS3Key(key: string): Promise<void> {
    if (!this.s3 || !this.bucket) return
    try {
      await this.s3.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      )
    } catch (e) {
      this.logger.warn(`S3 DeleteObject Idea Dump échoué (${key})`, e as Error)
    }
  }

  private serializeFolder(row: {
    id: string
    name: string
    color: string
    createdAt: Date
    updatedAt: Date
  }): IdeaDumpFolderDto {
    const color = IDEA_NOTE_COLORS.includes(row.color as IdeaNoteColorDto)
      ? (row.color as IdeaNoteColorDto)
      : 'blue'
    return {
      id: row.id,
      name: row.name,
      color,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private serializeNote(row: {
    id: string
    body: string
    color: string
    folderId: string | null
    reminderAt: Date | null
    pinned: boolean
    createdAt: Date
    updatedAt: Date
  }): IdeaDumpNoteDto {
    const color = IDEA_NOTE_COLORS.includes(row.color as IdeaNoteColorDto)
      ? (row.color as IdeaNoteColorDto)
      : 'none'
    return {
      id: row.id,
      body: row.body,
      color,
      folderId: row.folderId,
      reminderAt: row.reminderAt?.toISOString() ?? null,
      pinned: row.pinned,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }
}
