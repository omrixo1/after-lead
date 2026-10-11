import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { randomUUID } from 'crypto'
import { extname } from 'path'

import { PrismaService } from '../prisma/prisma.service'

import type { CreateCompanyDto } from './dto/create-company.dto'
import type { UpdateCompanyDto } from './dto/update-company.dto'

const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic'])

function trimOrNull(value: string | undefined): string | null {
  if (value === undefined) return null
  const t = value.trim()
  return t.length ? t : null
}

function safeImageExt(originalname: string | undefined): string {
  const e = (originalname && extname(originalname).toLowerCase()) || ''
  return ALLOWED_EXT.has(e) ? e : '.jpg'
}

export type CompanyRow = {
  id: string
  name: string
  description: string | null
  logo: string | null
  phone: string | null
  email: string | null
  taxId: string | null
  addressLine1: string | null
  addressLine2: string | null
  city: string | null
  zip: string | null
  province: string | null
  country: string | null
  ownerId: string
  createdAt: Date
  updatedAt: Date
  logoS3Key: string | null
  logoMime: string | null
}

@Injectable()
export class CompaniesService {
  private readonly logger = new Logger(CompaniesService.name)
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
      this.logger.log(`S3 logos société : bucket=${this.bucket} region=${region}`)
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
        'Téléversement du logo indisponible : configurez AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION et AWS_BUCKET_NAME sur le serveur.',
      )
    }
    return { client: this.s3, bucket: this.bucket }
  }

  private s3ObjectKey(originalname: string | undefined): string {
    const ext = safeImageExt(originalname)
    return `company-logos/${randomUUID()}${ext}`
  }

  private publicLogoUrl(key: string | null | undefined): string | null {
    if (!key || !this.publicBaseUrl) return null
    return `${this.publicBaseUrl}/${key}`
  }

  private mapCompany(row: CompanyRow) {
    const fromS3 = this.publicLogoUrl(row.logoS3Key)
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      logo: fromS3 ?? row.logo,
      phone: row.phone,
      email: row.email,
      taxId: row.taxId,
      addressLine1: row.addressLine1,
      addressLine2: row.addressLine2,
      city: row.city,
      zip: row.zip,
      province: row.province,
      country: row.country,
      ownerId: row.ownerId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }

  private async uploadLogoFile(file: Express.Multer.File): Promise<{ key: string; mime: string; url: string | null }> {
    if (!file.mimetype.startsWith('image/')) {
      throw new BadRequestException('Le logo doit être une image (JPEG, PNG, etc.).')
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
          CacheControl: 'public, max-age=31536000',
        }),
      )
    } catch (e) {
      this.logger.error(`S3 PutObject logo échoué (${key})`, e as Error)
      throw new BadRequestException('Impossible d’envoyer le logo vers le stockage S3.')
    }
    return { key, mime: file.mimetype, url: this.publicLogoUrl(key) }
  }

  private async deleteLogoFromS3(key: string | null | undefined): Promise<void> {
    if (!key || !this.s3 || !this.bucket) return
    try {
      await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }))
    } catch (e) {
      this.logger.warn(`S3 DeleteObject logo échoué (${key})`, e as Error)
    }
  }

  async list(ownerId: string) {
    const rows = await this.prisma.company.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'desc' },
    })
    return rows.map((r) => this.mapCompany(r as CompanyRow))
  }

  async getOne(id: string, ownerId: string) {
    const company = await this.prisma.company.findFirst({
      where: { id, ownerId },
    })
    if (!company) throw new NotFoundException('Company not found')
    return this.mapCompany(company as CompanyRow)
  }

  async create(
    ownerId: string,
    dto: CreateCompanyDto,
    file: Express.Multer.File | undefined,
  ) {
    let logo: string | null = null
    let logoS3Key: string | null = null
    let logoMime: string | null = null

    if (file?.buffer && file.size > 0) {
      const uploaded = await this.uploadLogoFile(file)
      logoS3Key = uploaded.key
      logoMime = uploaded.mime
      logo = uploaded.url
    }

    const row = await this.prisma.company.create({
      data: {
        name: dto.name.trim(),
        description: trimOrNull(dto.description),
        logo,
        logoS3Key,
        logoMime,
        phone: trimOrNull(dto.phone),
        email: trimOrNull(dto.email),
        taxId: trimOrNull(dto.taxId),
        addressLine1: trimOrNull(dto.addressLine1),
        addressLine2: trimOrNull(dto.addressLine2),
        city: trimOrNull(dto.city),
        zip: trimOrNull(dto.zip),
        province: trimOrNull(dto.province),
        country: trimOrNull(dto.country),
        ownerId,
      },
    })
    return this.mapCompany(row as CompanyRow)
  }

  async update(
    id: string,
    ownerId: string,
    dto: UpdateCompanyDto,
    file: Express.Multer.File | undefined,
    clearLogo?: boolean,
  ) {
    const existing = await this.prisma.company.findFirst({
      where: { id, ownerId },
    })
    if (!existing) throw new NotFoundException('Company not found')

    let logo = existing.logo
    let logoS3Key = existing.logoS3Key
    let logoMime = existing.logoMime

    if (clearLogo) {
      await this.deleteLogoFromS3(logoS3Key)
      logo = null
      logoS3Key = null
      logoMime = null
    } else if (file?.buffer && file.size > 0) {
      const uploaded = await this.uploadLogoFile(file)
      await this.deleteLogoFromS3(logoS3Key)
      logoS3Key = uploaded.key
      logoMime = uploaded.mime
      logo = uploaded.url ?? logo
    }

    const row = await this.prisma.company.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.description !== undefined && { description: trimOrNull(dto.description) }),
        logo,
        logoS3Key,
        logoMime,
        ...(dto.phone !== undefined && { phone: trimOrNull(dto.phone) }),
        ...(dto.email !== undefined && { email: trimOrNull(dto.email) }),
        ...(dto.taxId !== undefined && { taxId: trimOrNull(dto.taxId) }),
        ...(dto.addressLine1 !== undefined && { addressLine1: trimOrNull(dto.addressLine1) }),
        ...(dto.addressLine2 !== undefined && { addressLine2: trimOrNull(dto.addressLine2) }),
        ...(dto.city !== undefined && { city: trimOrNull(dto.city) }),
        ...(dto.zip !== undefined && { zip: trimOrNull(dto.zip) }),
        ...(dto.province !== undefined && { province: trimOrNull(dto.province) }),
        ...(dto.country !== undefined && { country: trimOrNull(dto.country) }),
      },
    })
    return this.mapCompany(row as CompanyRow)
  }

  async remove(id: string, ownerId: string) {
    const existing = await this.prisma.company.findFirst({
      where: { id, ownerId },
    })
    if (!existing) throw new NotFoundException('Company not found')
    await this.deleteLogoFromS3(existing.logoS3Key)
    await this.prisma.company.delete({ where: { id } })
    return { ok: true }
  }
}
