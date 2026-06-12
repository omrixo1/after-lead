import { Injectable, NotFoundException } from '@nestjs/common'
import type { Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

import builtinVariants from './section-variants/builtin-variants.json'

export type SectionVariantDto = {
  id: string
  sectionType: string
  label: string
  thumbnail: string
  props: Record<string, unknown>
  blocks?: Array<{ type: string; props: Record<string, unknown> }>
  scope: 'builtin' | 'tenant'
  tenantId?: string
}

const BUILTIN = builtinVariants as SectionVariantDto[]

@Injectable()
export class StorefrontSectionVariantsService {
  constructor(private readonly prisma: PrismaService) {}

  async listForType(tenantId: string, sectionType: string): Promise<SectionVariantDto[]> {
    const builtin = BUILTIN.filter((v) => v.sectionType === sectionType)
    const rows = await this.prisma.storefrontSectionVariant.findMany({
      where: { tenantId, sectionType },
      orderBy: { updatedAt: 'desc' },
    })
    return [...builtin, ...rows.map((row) => this.toDto(row))]
  }

  async create(
    tenantId: string,
    input: {
      sectionType: string
      label: string
      thumbnail?: string
      props: Record<string, unknown>
      blocks?: Array<{ type: string; props: Record<string, unknown> }>
    },
  ): Promise<SectionVariantDto> {
    const row = await this.prisma.storefrontSectionVariant.create({
      data: {
        tenantId,
        sectionType: input.sectionType,
        label: input.label.trim(),
        thumbnail: input.thumbnail?.trim() ?? '',
        props: input.props as Prisma.InputJsonValue,
        blocks: (input.blocks ?? []) as Prisma.InputJsonValue,
      },
    })
    return this.toDto(row)
  }

  async delete(tenantId: string, id: string): Promise<void> {
    const row = await this.prisma.storefrontSectionVariant.findFirst({
      where: { id, tenantId },
    })
    if (!row) throw new NotFoundException('Variante introuvable')
    await this.prisma.storefrontSectionVariant.delete({ where: { id } })
  }

  private toDto(row: {
    id: string
    tenantId: string
    sectionType: string
    label: string
    thumbnail: string
    props: unknown
    blocks: unknown
  }): SectionVariantDto {
    return {
      id: row.id,
      sectionType: row.sectionType,
      label: row.label,
      thumbnail: row.thumbnail,
      props: (row.props ?? {}) as Record<string, unknown>,
      blocks: (row.blocks ?? []) as Array<{ type: string; props: Record<string, unknown> }>,
      scope: 'tenant',
      tenantId: row.tenantId,
    }
  }
}
