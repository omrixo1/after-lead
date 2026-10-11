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
import { requireTenantFromUser } from '../common/require-tenant.util'
import { PrismaService } from '../prisma/prisma.service'

import type { Prisma } from '@prisma/client'

import type { CreateWorkPurchaseDto } from './dto/create-work-purchase.dto'
import type { UpdateWorkPurchaseDto } from './dto/update-work-purchase.dto'

export type WorkPurchaseListPage = {
  data: WorkPurchaseRow[]
  total: number
  nextCursor: string | null
  hasMore: boolean
}

const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic'])

export type WorkPurchaseRow = {
  id: string
  userId: string
  motive: string
  description: string | null
  spentAt: string
  amountTnd: number
  receiptAvailable: boolean
  /** URL directe si `AWS_S3_PUBLIC_BASE_URL` est configuré et le bucket autorisé la lecture publique (ou CDN). */
  receiptPublicUrl?: string | null
  createdAt: string
  updatedAt: string
  employeeEmail?: string
  employeeFullName?: string | null
}

function safeImageExt(originalname: string | undefined): string {
  const e = (originalname && extname(originalname).toLowerCase()) || ''
  return ALLOWED_EXT.has(e) ? e : '.jpg'
}

@Injectable()
export class WorkPurchasesService {
  private readonly logger = new Logger(WorkPurchasesService.name)
  private readonly s3: S3Client | null
  private readonly bucket: string | null
  /** Ex. https://bucket-ecom-erp.s3.eu-north-1.amazonaws.com (sans slash final). */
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
      this.logger.log(`S3 achats : bucket=${this.bucket} region=${region}`)
    } else {
      this.s3 = null
      if (!this.bucket && (ak || sk)) {
        this.logger.warn('AWS_BUCKET_NAME manquant — uploads de reçus désactivés.')
      }
    }
  }

  /** Lit la config Nest puis `process.env` (utile si `.env` chargé hors ConfigModule). */
  private envStr(key: string): string | undefined {
    const v = this.config.get<string>(key) ?? process.env[key]
    if (v == null) return undefined
    const t = String(v).trim()
    return t === '' ? undefined : t
  }

  private requireS3ForUpload(): { client: S3Client; bucket: string } {
    if (!this.s3 || !this.bucket) {
      throw new BadRequestException(
        'Téléversement des reçus indisponible : configurez AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION et AWS_BUCKET_NAME sur le serveur.',
      )
    }
    return { client: this.s3, bucket: this.bucket }
  }

  /** Clé plate : `work-purchases/{uuid}{ext}` (pas de sous-dossiers par utilisateur). */
  s3ObjectKey(originalname: string | undefined): string {
    const ext = safeImageExt(originalname)
    return `work-purchases/${randomUUID()}${ext}`
  }

  private publicReceiptUrl(key: string | null | undefined): string | null {
    if (!key || !this.publicBaseUrl) return null
    return `${this.publicBaseUrl}/${key}`
  }

  private async assertPurchaseAccess(
    user: JwtPayloadUser,
    row: { userId: string },
  ): Promise<void> {
    const tenantId = requireTenantFromUser(user)
    const owner = await this.prisma.user.findUnique({
      where: { id: row.userId },
      select: { tenantId: true },
    })
    if (!owner || owner.tenantId !== tenantId) {
      throw new ForbiddenException('Accès refusé à cette dépense.')
    }
    if (!user.isSuperAdmin && row.userId !== user.sub) {
      throw new ForbiddenException('Accès refusé à cette dépense.')
    }
  }

  private toNumber(d: { toString(): string }): number {
    return Number(d.toString())
  }

  private listWhere(user: JwtPayloadUser, tenantId: string): Prisma.WorkPurchaseWhereInput {
    // isSuperAdmin = propriétaire du tenant : toutes les dépenses de l'organisation.
    return user.isSuperAdmin
      ? { user: { tenantId } }
      : { userId: user.sub, user: { tenantId } }
  }

  private readonly listInclude = {
    user: { select: { email: true, fullName: true } },
  } as const

  async list(
    user: JwtPayloadUser,
    opts?: { limit?: number; cursor?: string },
  ): Promise<WorkPurchaseRow[] | WorkPurchaseListPage> {
    const tenantId = requireTenantFromUser(user)
    const where = this.listWhere(user, tenantId)

    if (!opts) {
      const rows = await this.prisma.workPurchase.findMany({
        where,
        include: this.listInclude,
        orderBy: { spentAt: 'desc' },
      })
      return rows.map((r) => this.mapRow(user, r))
    }

    const limit = Math.min(200, Math.max(1, opts.limit ?? 50))
    const cursorId = opts.cursor?.trim()

    const [total, rows] = await Promise.all([
      this.prisma.workPurchase.count({ where }),
      this.prisma.workPurchase.findMany({
        where,
        include: this.listInclude,
        orderBy: [{ spentAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursorId
          ? {
              cursor: { id: cursorId },
              skip: 1,
            }
          : {}),
      }),
    ])

    const hasMore = rows.length > limit
    const page = hasMore ? rows.slice(0, limit) : rows
    const data = page.map((r) => this.mapRow(user, r))
    const last = page[page.length - 1]

    return {
      data,
      total,
      nextCursor: hasMore && last ? last.id : null,
      hasMore,
    }
  }

  async create(
    user: JwtPayloadUser,
    dto: CreateWorkPurchaseDto,
    file: Express.Multer.File | undefined,
  ): Promise<WorkPurchaseRow> {
    const spentAt = dto.spentAt ? new Date(dto.spentAt) : new Date()
    if (Number.isNaN(spentAt.getTime())) {
      throw new BadRequestException('Date/heure invalide.')
    }

    let receiptS3Key: string | null = null
    let receiptMime: string | null = null

    const id = randomUUID()

    if (file?.buffer && file.size > 0) {
      if (!file.mimetype.startsWith('image/')) {
        throw new BadRequestException('Le reçu doit être une image (JPEG, PNG, etc.).')
      }
      const { client, bucket } = this.requireS3ForUpload()
      const key = this.s3ObjectKey(file.originalname)
      try {
        await client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            Body: file.buffer,
            ContentType: file.mimetype,
            CacheControl: 'private, max-age=31536000',
          }),
        )
      } catch (e) {
        this.logger.error(`S3 PutObject échoué (${key})`, e as Error)
        throw new BadRequestException('Impossible d’envoyer le reçu vers le stockage S3.')
      }
      receiptS3Key = key
      receiptMime = file.mimetype
    }

    let row
    try {
      row = await this.prisma.workPurchase.create({
        data: {
          id,
          userId: user.sub,
          motive: dto.motive.trim(),
          description: dto.description?.trim() || null,
          spentAt,
          amountTnd: dto.amountTnd,
          receiptS3Key,
          receiptMime,
        },
        include: { user: { select: { email: true, fullName: true } } },
      })
    } catch (e) {
      if (receiptS3Key && this.s3 && this.bucket) {
        await this.s3
          .send(new DeleteObjectCommand({ Bucket: this.bucket, Key: receiptS3Key }))
          .catch(() => {})
      }
      throw e
    }

    return this.mapRow(user, row)
  }

  async getReceiptStream(
    user: JwtPayloadUser,
    id: string,
  ): Promise<{ stream: Readable; mime: string }> {
    const row = await this.prisma.workPurchase.findUnique({ where: { id } })
    if (!row) throw new NotFoundException('Dépense introuvable.')
    await this.assertPurchaseAccess(user, row)
    if (!row.receiptS3Key || !row.receiptMime) {
      throw new NotFoundException('Aucun reçu pour cette dépense.')
    }
    if (!this.s3 || !this.bucket) {
      throw new ServiceUnavailableException(
        'Lecture du reçu impossible : configuration S3 absente sur le serveur.',
      )
    }
    const client = this.s3
    const bucket = this.bucket
    const out = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: row.receiptS3Key,
      }),
    )
    const body = out.Body
    if (!body) {
      throw new NotFoundException('Reçu vide sur S3.')
    }
    return { stream: body as Readable, mime: row.receiptMime }
  }

  private mapRow(
    user: JwtPayloadUser,
    r: {
      id: string
      userId: string
      motive: string
      description: string | null
      spentAt: Date
      amountTnd: { toString(): string }
      receiptS3Key: string | null
      createdAt: Date
      updatedAt: Date
      user: { email: string; fullName: string | null }
    },
  ): WorkPurchaseRow {
    return {
      id: r.id,
      userId: r.userId,
      motive: r.motive,
      description: r.description,
      spentAt: r.spentAt.toISOString(),
      amountTnd: this.toNumber(r.amountTnd),
      receiptAvailable: Boolean(r.receiptS3Key),
      receiptPublicUrl: this.publicReceiptUrl(r.receiptS3Key),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      ...(user.isSuperAdmin
        ? {
            employeeEmail: r.user.email,
            employeeFullName: r.user.fullName,
          }
        : {}),
    }
  }

  async update(
    user: JwtPayloadUser,
    id: string,
    dto: UpdateWorkPurchaseDto,
    file: Express.Multer.File | undefined,
  ): Promise<WorkPurchaseRow> {
    const existing = await this.prisma.workPurchase.findUnique({
      where: { id },
      include: { user: { select: { email: true, fullName: true } } },
    })
    if (!existing) throw new NotFoundException('Dépense introuvable.')
    await this.assertPurchaseAccess(user, existing)

    const hasMeta =
      dto.motive !== undefined ||
      dto.description !== undefined ||
      dto.spentAt !== undefined ||
      dto.amountTnd !== undefined
    const hasFile = Boolean(file?.buffer && file.size > 0)
    if (!hasMeta && !hasFile) {
      throw new BadRequestException('Aucune modification à enregistrer.')
    }

    let spentAt: Date | undefined
    if (dto.spentAt !== undefined && dto.spentAt !== '') {
      spentAt = new Date(dto.spentAt)
      if (Number.isNaN(spentAt.getTime())) {
        throw new BadRequestException('Date/heure invalide.')
      }
    }

    let uploadedKey: string | null = null
    let uploadedMime: string | null = null
    if (hasFile) {
      if (!file!.mimetype.startsWith('image/')) {
        throw new BadRequestException('Le reçu doit être une image (JPEG, PNG, etc.).')
      }
      const { client, bucket } = this.requireS3ForUpload()
      uploadedKey = this.s3ObjectKey(file!.originalname)
      uploadedMime = file!.mimetype
      try {
        await client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: uploadedKey,
            Body: file!.buffer,
            ContentType: file!.mimetype,
            CacheControl: 'private, max-age=31536000',
          }),
        )
      } catch (e) {
        this.logger.error(`S3 PutObject échoué (${uploadedKey})`, e as Error)
        throw new BadRequestException('Impossible d’envoyer le reçu vers le stockage S3.')
      }
    }

    const data: {
      motive?: string
      description?: string | null
      spentAt?: Date
      amountTnd?: number
      receiptS3Key?: string | null
      receiptMime?: string | null
    } = {}
    if (dto.motive !== undefined) data.motive = dto.motive.trim()
    if (dto.description !== undefined) data.description = dto.description.trim() || null
    if (spentAt !== undefined) data.spentAt = spentAt
    if (dto.amountTnd !== undefined) data.amountTnd = dto.amountTnd
    if (uploadedKey) {
      data.receiptS3Key = uploadedKey
      data.receiptMime = uploadedMime
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Aucune modification à enregistrer.')
    }

    let row
    try {
      row = await this.prisma.workPurchase.update({
        where: { id },
        data,
        include: { user: { select: { email: true, fullName: true } } },
      })
    } catch (e) {
      if (uploadedKey && this.s3 && this.bucket) {
        await this.s3
          .send(new DeleteObjectCommand({ Bucket: this.bucket, Key: uploadedKey }))
          .catch(() => {})
      }
      throw e
    }

    if (uploadedKey && existing.receiptS3Key && this.s3 && this.bucket) {
      await this.s3
        .send(new DeleteObjectCommand({ Bucket: this.bucket, Key: existing.receiptS3Key }))
        .catch((err) => this.logger.warn(`S3 delete ancien reçu: ${(err as Error).message}`))
    }

    return this.mapRow(user, row)
  }

  async remove(user: JwtPayloadUser, id: string): Promise<void> {
    const row = await this.prisma.workPurchase.findUnique({ where: { id } })
    if (!row) throw new NotFoundException('Dépense introuvable.')
    await this.assertPurchaseAccess(user, row)

    const key = row.receiptS3Key
    if (key && this.s3 && this.bucket) {
      await this.s3
        .send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }))
        .catch((err) => this.logger.warn(`S3 DeleteObject ${key}: ${(err as Error).message}`))
    }

    await this.prisma.workPurchase.delete({ where: { id } })
  }
}
