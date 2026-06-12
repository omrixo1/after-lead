import { randomUUID } from 'node:crypto'

import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import type { Response } from 'express'

const MAX_IMAGE_BYTES = 4 * 1024 * 1024

export type StorefrontProductImageUploadDto = {
  url: string
  key: string
  mime: string
}

export type StockImageSearchResult = {
  enabled: boolean
  photos: Array<{
    id: number
    alt: string
    photographer: string
    url: string
    thumbnailUrl: string
  }>
  page: number
  perPage: number
  totalResults: number
  hasMore: boolean
}

@Injectable()
export class StorefrontMediaService {
  private readonly logger = new Logger(StorefrontMediaService.name)
  private readonly s3: S3Client | null
  private readonly bucket: string | null
  private readonly region: string
  private readonly publicBaseUrl: string | null

  constructor(private readonly config: ConfigService) {
    const ak = this.envStr('AWS_ACCESS_KEY_ID')
    const sk = this.envStr('AWS_SECRET_ACCESS_KEY')
    this.region = this.envStr('AWS_REGION') || 'eu-north-1'
    this.bucket = this.envStr('AWS_BUCKET_NAME') || null
    this.publicBaseUrl =
      this.envStr('AWS_S3_PUBLIC_BASE_URL')?.replace(/\/+$/, '') || null

    if (ak && sk && this.bucket) {
      this.s3 = new S3Client({
        region: this.region,
        credentials: { accessKeyId: ak, secretAccessKey: sk },
      })
      this.logger.log(`S3 catalogue vitrine : bucket=${this.bucket} region=${this.region}`)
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

  private s3ObjectKey(tenantId: string): string {
    return `storefront-catalog/${tenantId}/${randomUUID()}.webp`
  }

  /** URL servie via proxy ERP (bucket S3 souvent privé). */
  dashboardServePath(key: string): string {
    return `/storefront/product-images/serve?key=${encodeURIComponent(key)}`
  }

  publicServePath(key: string): string {
    return `/public/product-images/serve?key=${encodeURIComponent(key)}`
  }

  extractObjectKeyFromStoredUrl(url: string): string | null {
    const raw = url?.trim()
    if (!raw) return null
    if (raw.startsWith('storefront-catalog/')) return raw
    if (raw.startsWith('/storefront-catalog/')) return raw.slice(1)
    if (raw.startsWith('/storefront/product-images/serve') || raw.startsWith('/public/product-images/serve')) {
      try {
        const q = raw.includes('?') ? raw.split('?')[1] : ''
        const key = new URLSearchParams(q).get('key')
        return key?.trim() || null
      } catch {
        return null
      }
    }
    try {
      const parsed = new URL(raw)
      const path = decodeURIComponent(parsed.pathname.replace(/^\//, ''))
      if (path.startsWith('storefront-catalog/')) return path
      if (this.publicBaseUrl && raw.startsWith(`${this.publicBaseUrl}/`)) {
        return raw.slice(this.publicBaseUrl.length + 1)
      }
      if (this.bucket) {
        const direct = `https://${this.bucket}.s3.${this.region}.amazonaws.com/`
        const dual = `https://s3.${this.region}.amazonaws.com/${this.bucket}/`
        if (raw.startsWith(direct)) return raw.slice(direct.length)
        if (raw.startsWith(dual)) return raw.slice(dual.length)
      }
    } catch {
      return null
    }
    return null
  }

  assertKeyOwnedByTenant(tenantId: string, key: string): void {
    const prefix = `storefront-catalog/${tenantId}/`
    if (!key.startsWith(prefix)) {
      throw new BadRequestException('Image introuvable.')
    }
  }

  rewriteStoredImageUrl(
    url: string,
    tenantId: string,
    audience: 'dashboard' | 'public',
  ): string {
    const trimmed = url?.trim()
    if (!trimmed) return ''
    if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed
    if (
      trimmed.startsWith('/storefront/product-images/serve') ||
      trimmed.startsWith('/public/product-images/serve')
    ) {
      return trimmed
    }
    const key = this.extractObjectKeyFromStoredUrl(trimmed)
    if (!key) return trimmed
    try {
      this.assertKeyOwnedByTenant(tenantId, key)
    } catch {
      return trimmed
    }
    return audience === 'public' ? this.publicServePath(key) : this.dashboardServePath(key)
  }

  rewriteStoredImageUrls(
    urls: string[] | null | undefined,
    tenantId: string,
    audience: 'dashboard' | 'public',
  ): string[] {
    return (urls ?? []).map((u) => this.rewriteStoredImageUrl(u, tenantId, audience))
  }

  async streamImageToResponse(
    tenantId: string,
    key: string,
    res: Response,
  ): Promise<void> {
    this.assertKeyOwnedByTenant(tenantId, key)
    if (!this.s3 || !this.bucket) {
      throw new BadRequestException('Lecture image indisponible (S3 non configuré).')
    }
    const out = await this.s3.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    )
    if (!out.Body) {
      throw new BadRequestException('Image introuvable.')
    }
    res.setHeader('Content-Type', out.ContentType ?? 'image/webp')
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    const stream = out.Body as NodeJS.ReadableStream
    await new Promise<void>((resolve, reject) => {
      stream.on('error', reject)
      stream.on('end', resolve)
      stream.pipe(res)
    })
  }

  async uploadProductImage(
    tenantId: string,
    file: Express.Multer.File,
  ): Promise<StorefrontProductImageUploadDto> {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Fichier image requis.')
    }
    if (file.mimetype !== 'image/webp') {
      throw new BadRequestException(
        'Seules les images WebP sont acceptées (convertissez JPEG/PNG côté client).',
      )
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Image trop volumineuse (max. 4 Mo).')
    }

    const { client, bucket } = this.requireS3ForUpload()
    const key = this.s3ObjectKey(tenantId)

    try {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: file.buffer,
          ContentType: 'image/webp',
          CacheControl: 'public, max-age=31536000',
        }),
      )
    } catch (e) {
      this.logger.error(`S3 PutObject catalogue vitrine échoué (${key})`, e as Error)
      throw new BadRequestException('Impossible d’envoyer l’image vers S3.')
    }

    return {
      url: this.dashboardServePath(key),
      key,
      mime: 'image/webp',
    }
  }

  isStockImageSearchEnabled(): boolean {
    return Boolean(this.envStr('PEXELS_API_KEY'))
  }

  /** Recherche Pexels — clé API côté serveur uniquement. */
  async searchStockImages(
    query: string,
    page = 1,
  ): Promise<StockImageSearchResult> {
    const apiKey = this.envStr('PEXELS_API_KEY')
    if (!apiKey) {
      return {
        enabled: false,
        photos: [],
        page: 1,
        perPage: 0,
        totalResults: 0,
        hasMore: false,
      }
    }

    const q = query.trim()
    if (!q) {
      throw new BadRequestException('Terme de recherche requis.')
    }

    const perPage = 20
    const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1
    const url = new URL('https://api.pexels.com/v1/search')
    url.searchParams.set('query', q)
    url.searchParams.set('per_page', String(perPage))
    url.searchParams.set('page', String(safePage))

    let pexelsRes: globalThis.Response
    try {
      pexelsRes = await fetch(url, {
        headers: { Authorization: apiKey },
      })
    } catch (e) {
      this.logger.error('Pexels search network error', e as Error)
      throw new BadRequestException('Recherche d’images indisponible.')
    }

    if (!pexelsRes.ok) {
      this.logger.warn(`Pexels search HTTP ${pexelsRes.status}`)
      throw new BadRequestException('Recherche d’images indisponible.')
    }

    const data = (await pexelsRes.json()) as {
      photos?: Array<{
        id: number
        alt?: string
        photographer?: string
        url?: string
        src?: { medium?: string; large?: string; landscape?: string }
      }>
      total_results?: number
      page?: number
      per_page?: number
      next_page?: string
    }

    const photos = (data.photos ?? [])
      .map((photo) => {
        const imageUrl =
          photo.src?.large?.trim() ||
          photo.src?.landscape?.trim() ||
          photo.src?.medium?.trim() ||
          ''
        if (!imageUrl) return null
        return {
          id: photo.id,
          alt: photo.alt?.trim() || 'Photo Pexels',
          photographer: photo.photographer?.trim() || 'Pexels',
          url: imageUrl,
          thumbnailUrl: photo.src?.medium?.trim() || imageUrl,
        }
      })
      .filter((p): p is StockImageSearchResult['photos'][number] => p != null)

    return {
      enabled: true,
      photos,
      page: data.page ?? safePage,
      perPage: data.per_page ?? perPage,
      totalResults: data.total_results ?? photos.length,
      hasMore: Boolean(data.next_page),
    }
  }
}
