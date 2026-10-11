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
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { randomUUID } from 'crypto'
import { basename, extname } from 'path'
import type { Readable } from 'stream'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { PrismaService } from '../prisma/prisma.service'

import {
  DRIVE_TRASH_PURGE_BATCH_SIZE,
  DRIVE_TRASH_RETENTION_DAYS,
} from './drive.constants'
import {
  DRIVE_FOLDER_COLORS,
  type CreateDriveFolderDto,
  type DriveFolderColorDto,
  type UpdateDriveFolderDto,
  type UpdateDriveFileDto,
} from './dto/drive.dto'

const MAX_FILE_BYTES = 50 * 1024 * 1024

const BLOCKED_EXT = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.msi',
  '.dll',
  '.scr',
  '.com',
  '.ps1',
])

export type DriveFolderDto = {
  id: string
  name: string
  color: DriveFolderColorDto
  parentFolderId: string | null
  createdAt: string
  updatedAt: string
}

export type DriveFileDto = {
  id: string
  name: string
  mime: string
  sizeBytes: number
  folderId: string | null
  url: string
  createdAt: string
  updatedAt: string
}

export type DriveWorkspaceDto = {
  folders: DriveFolderDto[]
  files: DriveFileDto[]
}

export type DriveTrashItemDto = {
  deletedAt: string
  purgeAt: string
  daysRemaining: number
}

export type DriveTrashFolderDto = DriveFolderDto & DriveTrashItemDto & {
  fileCount: number
}

export type DriveTrashFileDto = DriveFileDto & DriveTrashItemDto

export type DriveTrashDto = {
  retentionDays: number
  folders: DriveTrashFolderDto[]
  files: DriveTrashFileDto[]
}

function safeFileExt(originalname: string | undefined): string {
  const e = (originalname && extname(originalname).toLowerCase()) || ''
  if (!e || e.length > 12) return ''
  if (BLOCKED_EXT.has(e)) return ''
  return e
}

function sanitizeDisplayName(originalname: string | undefined): string {
  const raw = (originalname && basename(originalname)) || 'fichier'
  const trimmed = raw.trim().slice(0, 500)
  return trimmed || 'fichier'
}

@Injectable()
export class DriveService {
  private readonly logger = new Logger(DriveService.name)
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
      this.logger.log(`S3 Drive : bucket=${this.bucket} region=${region}`)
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
    const ext = safeFileExt(originalname)
    return `drive/${tenantId}/${userId}/${randomUUID()}${ext}`
  }

  private publicAssetUrl(key: string): string | null {
    if (!this.publicBaseUrl) return null
    return `${this.publicBaseUrl}/${key}`
  }

  private fileContentPath(fileId: string): string {
    return `/drive/files/${fileId}/content`
  }

  private async resolveFileUrl(fileId: string, s3Key: string): Promise<string> {
    if (this.s3 && this.bucket) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return getSignedUrl(this.s3 as any, new GetObjectCommand({ Bucket: this.bucket, Key: s3Key }), {
        expiresIn: 3600,
      })
    }
    return this.publicAssetUrl(s3Key) ?? this.fileContentPath(fileId)
  }

  private assertOwner(userId: string, ownerId: string): void {
    if (userId !== ownerId) {
      throw new ForbiddenException('Accès refusé.')
    }
  }

  private activeUserScope(tenantId: string, userId: string) {
    return { tenantId, userId, deletedAt: null as Date | null }
  }

  private trashMeta(deletedAt: Date): DriveTrashItemDto {
    const purgeAt = new Date(deletedAt)
    purgeAt.setUTCDate(purgeAt.getUTCDate() + DRIVE_TRASH_RETENTION_DAYS)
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
    const folder = await this.prisma.driveFolder.findFirst({
      where: { id: folderId, ...this.activeUserScope(tenantId, userId) },
    })
    if (!folder) {
      throw new BadRequestException('Dossier introuvable.')
    }
  }

  /** Vérifie que la chaîne de dossiers parents n’est pas en corbeille. */
  private async assertFolderChainNotTrashed(
    tenantId: string,
    userId: string,
    folderId: string,
  ): Promise<void> {
    let currentId: string | null = folderId
    for (let depth = 0; depth < 64 && currentId; depth += 1) {
      const folderIdToCheck: string = currentId
      const row = await this.prisma.driveFolder.findFirst({
        where: { id: folderIdToCheck, tenantId, userId },
        select: { deletedAt: true, parentFolderId: true },
      })
      if (!row) return
      if (row.deletedAt) {
        throw new BadRequestException(
          'Restaurez d’abord le dossier parent depuis la corbeille.',
        )
      }
      currentId = row.parentFolderId
    }
  }

  /** IDs des sous-dossiers actifs (récursif). */
  private async collectActiveDescendantFolderIds(
    tenantId: string,
    userId: string,
    rootFolderId: string,
  ): Promise<string[]> {
    const rows = await this.prisma.driveFolder.findMany({
      where: this.activeUserScope(tenantId, userId),
      select: { id: true, parentFolderId: true },
    })
    const byParent = new Map<string | null, string[]>()
    for (const r of rows) {
      const key = r.parentFolderId
      const list = byParent.get(key) ?? []
      list.push(r.id)
      byParent.set(key, list)
    }
    const out: string[] = []
    const stack = [...(byParent.get(rootFolderId) ?? [])]
    while (stack.length) {
      const id = stack.pop()!
      out.push(id)
      const children = byParent.get(id)
      if (children?.length) stack.push(...children)
    }
    return out
  }

  /** Sous-dossiers en corbeille sous `rootFolderId` (récursif). */
  private async collectTrashedDescendantFolderIds(
    tenantId: string,
    userId: string,
    rootFolderId: string,
  ): Promise<string[]> {
    const rows = await this.prisma.driveFolder.findMany({
      where: { tenantId, userId, deletedAt: { not: null } },
      select: { id: true, parentFolderId: true },
    })
    const byParent = new Map<string | null, string[]>()
    for (const r of rows) {
      const key = r.parentFolderId
      const list = byParent.get(key) ?? []
      list.push(r.id)
      byParent.set(key, list)
    }
    const out: string[] = []
    const stack = [...(byParent.get(rootFolderId) ?? [])]
    while (stack.length) {
      const id = stack.pop()!
      out.push(id)
      const children = byParent.get(id)
      if (children?.length) stack.push(...children)
    }
    return out
  }

  async getWorkspace(tenantId: string, userId: string): Promise<DriveWorkspaceDto> {
    const scope = this.activeUserScope(tenantId, userId)
    const [folders, files] = await Promise.all([
      this.prisma.driveFolder.findMany({
        where: scope,
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.driveFile.findMany({
        where: scope,
        orderBy: { updatedAt: 'desc' },
      }),
    ])
    return {
      folders: folders.map((f) => this.serializeFolder(f)),
      files: await Promise.all(files.map((f) => this.serializeFile(f))),
    }
  }

  async getTrash(tenantId: string, userId: string): Promise<DriveTrashDto> {
    const [folders, files] = await Promise.all([
      this.prisma.driveFolder.findMany({
        where: { tenantId, userId, deletedAt: { not: null } },
        orderBy: { deletedAt: 'desc' },
      }),
      this.prisma.driveFile.findMany({
        where: { tenantId, userId, deletedAt: { not: null } },
        orderBy: { deletedAt: 'desc' },
      }),
    ])

    const fileCountByFolder = new Map<string, number>()
    for (const file of files) {
      if (!file.folderId) continue
      fileCountByFolder.set(file.folderId, (fileCountByFolder.get(file.folderId) ?? 0) + 1)
    }

    return {
      retentionDays: DRIVE_TRASH_RETENTION_DAYS,
      folders: folders.map((f) => ({
        ...this.serializeFolder(f),
        ...this.trashMeta(f.deletedAt!),
        fileCount: fileCountByFolder.get(f.id) ?? 0,
      })),
      files: await Promise.all(
        files.map(async (f) => ({
          ...(await this.serializeFile(f)),
          ...this.trashMeta(f.deletedAt!),
        })),
      ),
    }
  }

  async createFolder(
    tenantId: string,
    userId: string,
    dto: CreateDriveFolderDto,
  ): Promise<DriveFolderDto> {
    const parentFolderId = dto.parentFolderId?.trim() || null
    if (parentFolderId) {
      await this.assertFolderInScope(tenantId, userId, parentFolderId)
    }
    const row = await this.prisma.driveFolder.create({
      data: {
        tenantId,
        userId,
        parentFolderId,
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
    dto: UpdateDriveFolderDto,
  ): Promise<DriveFolderDto> {
    const existing = await this.prisma.driveFolder.findFirst({
      where: { id, ...this.activeUserScope(tenantId, userId) },
    })
    if (!existing) throw new NotFoundException('Dossier introuvable.')

    const row = await this.prisma.driveFolder.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.color !== undefined ? { color: dto.color } : {}),
      },
    })
    return this.serializeFolder(row)
  }

  async removeFolder(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.driveFolder.findFirst({
      where: { id, ...this.activeUserScope(tenantId, userId) },
    })
    if (!existing) throw new NotFoundException('Dossier introuvable.')

    const descendantIds = await this.collectActiveDescendantFolderIds(tenantId, userId, id)
    const folderIds = [id, ...descendantIds]
    const now = new Date()
    await this.prisma.$transaction([
      this.prisma.driveFile.updateMany({
        where: {
          folderId: { in: folderIds },
          tenantId,
          userId,
          deletedAt: null,
        },
        data: { deletedAt: now },
      }),
      this.prisma.driveFolder.updateMany({
        where: { id: { in: folderIds }, tenantId, userId, deletedAt: null },
        data: { deletedAt: now },
      }),
    ])
    return { ok: true as const, deletedAt: now.toISOString() }
  }

  async uploadFile(
    tenantId: string,
    userId: string,
    file: Express.Multer.File,
    folderId?: string | null,
  ): Promise<DriveFileDto> {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Fichier requis.')
    }
    if (file.size > MAX_FILE_BYTES) {
      throw new BadRequestException('Fichier trop volumineux (max. 50 Mo).')
    }
    const ext = safeFileExt(file.originalname)
    if (file.originalname && extname(file.originalname).toLowerCase() && !ext) {
      throw new BadRequestException('Type de fichier non autorisé.')
    }

    await this.assertFolderInScope(tenantId, userId, folderId)

    const { client, bucket } = this.requireS3ForUpload()
    const key = this.s3ObjectKey(tenantId, userId, file.originalname)
    const fileId = randomUUID()
    const mime = file.mimetype || 'application/octet-stream'

    try {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: file.buffer,
          ContentType: mime,
          CacheControl: 'private, max-age=3600',
        }),
      )
    } catch (e) {
      this.logger.error(`S3 PutObject Drive échoué (${key})`, e as Error)
      throw new BadRequestException('Impossible d’envoyer le fichier vers S3.')
    }

    const row = await this.prisma.driveFile.create({
      data: {
        id: fileId,
        tenantId,
        userId,
        folderId: folderId ?? null,
        name: sanitizeDisplayName(file.originalname),
        s3Key: key,
        mime,
        sizeBytes: file.size,
      },
    })

    if (folderId) {
      await this.prisma.driveFolder.update({
        where: { id: folderId },
        data: { updatedAt: new Date() },
      })
    }

    return this.serializeFile(row)
  }

  async updateFile(
    tenantId: string,
    userId: string,
    id: string,
    dto: UpdateDriveFileDto,
  ): Promise<DriveFileDto> {
    const existing = await this.prisma.driveFile.findFirst({
      where: { id, ...this.activeUserScope(tenantId, userId) },
    })
    if (!existing) throw new NotFoundException('Fichier introuvable.')

    if (dto.folderId !== undefined) {
      await this.assertFolderInScope(tenantId, userId, dto.folderId)
    }

    const row = await this.prisma.driveFile.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.folderId !== undefined ? { folderId: dto.folderId } : {}),
      },
    })
    return this.serializeFile(row)
  }

  async removeFile(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.driveFile.findFirst({
      where: { id, ...this.activeUserScope(tenantId, userId) },
    })
    if (!existing) throw new NotFoundException('Fichier introuvable.')

    const now = new Date()
    await this.prisma.driveFile.update({
      where: { id },
      data: { deletedAt: now },
    })
    return { ok: true as const, deletedAt: now.toISOString() }
  }

  async restoreFolder(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.driveFolder.findFirst({
      where: { id, tenantId, userId, deletedAt: { not: null } },
    })
    if (!existing) throw new NotFoundException('Élément introuvable dans la corbeille.')

    if (existing.parentFolderId) {
      const parent = await this.prisma.driveFolder.findFirst({
        where: { id: existing.parentFolderId, tenantId, userId },
      })
      if (parent?.deletedAt) {
        throw new BadRequestException(
          'Restaurez d’abord le dossier parent depuis la corbeille.',
        )
      }
    }

    const descendantIds = await this.collectTrashedDescendantFolderIds(
      tenantId,
      userId,
      id,
    )
    const folderIds = [id, ...descendantIds]

    await this.prisma.$transaction([
      this.prisma.driveFile.updateMany({
        where: {
          folderId: { in: folderIds },
          tenantId,
          userId,
          deletedAt: { not: null },
        },
        data: { deletedAt: null },
      }),
      this.prisma.driveFolder.updateMany({
        where: { id: { in: folderIds }, tenantId, userId, deletedAt: { not: null } },
        data: { deletedAt: null },
      }),
    ])
    return { ok: true as const }
  }

  async restoreFile(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.driveFile.findFirst({
      where: { id, tenantId, userId, deletedAt: { not: null } },
    })
    if (!existing) throw new NotFoundException('Élément introuvable dans la corbeille.')

    if (existing.folderId) {
      await this.assertFolderChainNotTrashed(tenantId, userId, existing.folderId)
    }

    await this.prisma.driveFile.update({
      where: { id },
      data: { deletedAt: null },
    })
    return { ok: true as const }
  }

  async purgeFilePermanently(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.driveFile.findFirst({
      where: { id, tenantId, userId, deletedAt: { not: null } },
    })
    if (!existing) throw new NotFoundException('Élément introuvable dans la corbeille.')

    await this.deleteS3Key(existing.s3Key)
    await this.prisma.driveFile.delete({ where: { id } })
    return { ok: true as const }
  }

  async purgeFolderPermanently(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.driveFolder.findFirst({
      where: { id, tenantId, userId, deletedAt: { not: null } },
    })
    if (!existing) throw new NotFoundException('Élément introuvable dans la corbeille.')

    const descendantIds = await this.collectTrashedDescendantFolderIds(
      tenantId,
      userId,
      id,
    )
    const folderIds = [id, ...descendantIds]

    const files = await this.prisma.driveFile.findMany({
      where: { folderId: { in: folderIds }, tenantId, userId },
      select: { s3Key: true },
    })
    await Promise.all(files.map((f) => this.deleteS3Key(f.s3Key)))
    await this.prisma.$transaction([
      this.prisma.driveFile.deleteMany({
        where: { folderId: { in: folderIds }, tenantId, userId },
      }),
      this.prisma.driveFolder.deleteMany({
        where: { id: { in: folderIds }, tenantId, userId },
      }),
    ])
    return { ok: true as const }
  }

  /** Purge globale des éléments expirés (cron). Retourne le nombre d’objets S3 supprimés. */
  async purgeExpiredTrash(): Promise<{ filesPurged: number; foldersPurged: number }> {
    const cutoff = new Date()
    cutoff.setUTCDate(cutoff.getUTCDate() - DRIVE_TRASH_RETENTION_DAYS)

    let filesPurged = 0
    let foldersPurged = 0

    for (;;) {
      const batch = await this.prisma.driveFile.findMany({
        where: { deletedAt: { not: null, lt: cutoff } },
        select: { id: true, s3Key: true },
        take: DRIVE_TRASH_PURGE_BATCH_SIZE,
        orderBy: { deletedAt: 'asc' },
      })
      if (!batch.length) break

      await Promise.all(batch.map((f) => this.deleteS3Key(f.s3Key)))
      await this.prisma.driveFile.deleteMany({
        where: { id: { in: batch.map((f) => f.id) } },
      })
      filesPurged += batch.length
    }

    for (;;) {
      const batch = await this.prisma.driveFolder.findMany({
        where: { deletedAt: { not: null, lt: cutoff } },
        select: { id: true },
        take: DRIVE_TRASH_PURGE_BATCH_SIZE,
        orderBy: { deletedAt: 'asc' },
      })
      if (!batch.length) break

      await this.prisma.driveFolder.deleteMany({
        where: { id: { in: batch.map((f) => f.id) } },
      })
      foldersPurged += batch.length
    }

    if (filesPurged > 0 || foldersPurged > 0) {
      this.logger.log(
        `Corbeille Drive purgée : ${filesPurged} fichier(s), ${foldersPurged} dossier(s) (avant ${cutoff.toISOString()})`,
      )
    }

    return { filesPurged, foldersPurged }
  }

  async getFileStream(
    user: JwtPayloadUser,
    tenantId: string,
    fileId: string,
  ): Promise<{ stream: Readable; mime: string; name: string }> {
    const row = await this.prisma.driveFile.findFirst({
      where: { id: fileId, tenantId },
    })
    if (!row) throw new NotFoundException('Fichier introuvable.')
    if (row.deletedAt) {
      const purgeAt = new Date(row.deletedAt)
      purgeAt.setUTCDate(purgeAt.getUTCDate() + DRIVE_TRASH_RETENTION_DAYS)
      if (Date.now() >= purgeAt.getTime()) {
        throw new NotFoundException('Fichier introuvable.')
      }
    }
    this.assertOwner(user.sub, row.userId)

    if (!this.s3 || !this.bucket) {
      throw new ServiceUnavailableException('Lecture S3 indisponible.')
    }

    const out = await this.s3.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: row.s3Key }),
    )
    const body = out.Body
    if (!body) throw new NotFoundException('Fichier vide sur S3.')
    return { stream: body as Readable, mime: row.mime, name: row.name }
  }

  private async deleteS3Key(key: string): Promise<void> {
    if (!this.s3 || !this.bucket) return
    try {
      await this.s3.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      )
    } catch (e) {
      this.logger.warn(`S3 DeleteObject Drive échoué (${key})`, e as Error)
    }
  }

  private serializeFolder(row: {
    id: string
    name: string
    color: string
    parentFolderId?: string | null
    createdAt: Date
    updatedAt: Date
  }): DriveFolderDto {
    const color = DRIVE_FOLDER_COLORS.includes(row.color as DriveFolderColorDto)
      ? (row.color as DriveFolderColorDto)
      : 'blue'
    return {
      id: row.id,
      name: row.name,
      color,
      parentFolderId: row.parentFolderId ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private async serializeFile(row: {
    id: string
    name: string
    mime: string
    sizeBytes: number
    folderId: string | null
    s3Key: string
    createdAt: Date
    updatedAt: Date
  }): Promise<DriveFileDto> {
    return {
      id: row.id,
      name: row.name,
      mime: row.mime,
      sizeBytes: row.sizeBytes,
      folderId: row.folderId,
      url: await this.resolveFileUrl(row.id, row.s3Key),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }
}
