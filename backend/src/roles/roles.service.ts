import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'

import type { CreateRoleDto } from './dto/create-role.dto'
import type { UpdateRoleDto } from './dto/update-role.dto'
import { slugifyRoleLabel } from './slugify'

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  list(tenantId: string) {
    return this.prisma.role.findMany({
      where: { tenantId },
      orderBy: { slug: 'asc' },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        hrDefaultPaymentType: true,
      },
    })
  }

  /** Slug interne unique, dérivé du libellé (l’utilisateur ne le saisit pas). */
  private async allocateUniqueSlug(label: string): Promise<string> {
    let base = slugifyRoleLabel(label)
    if (base.length < 2) base = 'poste'
    let candidate = base
    for (let n = 0; n < 10_000; n += 1) {
      const row = await this.prisma.role.findUnique({ where: { slug: candidate } })
      if (!row) return candidate
      candidate = `${base}-${n + 2}`
      if (candidate.length > 100) {
        candidate = `${base.slice(0, 40)}-${n + 2}`
      }
    }
    throw new ConflictException('Impossible d’attribuer un identifiant unique pour ce poste.')
  }

  async create(tenantId: string, dto: CreateRoleDto) {
    const name = dto.name.trim()
    if (!name) {
      throw new BadRequestException('Indiquez un libellé pour le poste.')
    }
    const slug = await this.allocateUniqueSlug(name)
    return this.prisma.role.create({
      data: {
        tenantId,
        slug,
        name,
        description: dto.description?.trim() ? dto.description.trim() : null,
      },
      select: { id: true, slug: true, name: true, description: true, hrDefaultPaymentType: true },
    })
  }

  async update(tenantId: string, id: string, dto: UpdateRoleDto) {
    const row = await this.prisma.role.findFirst({ where: { id, tenantId } })
    if (!row) {
      throw new NotFoundException('Poste introuvable.')
    }
    return this.prisma.role.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? {
              description:
                dto.description == null || String(dto.description).trim() === ''
                  ? null
                  : String(dto.description).trim(),
            }
          : {}),
        ...(dto.hrDefaultPaymentType !== undefined
          ? {
              hrDefaultPaymentType:
                dto.hrDefaultPaymentType == null || dto.hrDefaultPaymentType === ''
                  ? null
                  : dto.hrDefaultPaymentType,
            }
          : {}),
      },
      select: { id: true, slug: true, name: true, description: true, hrDefaultPaymentType: true },
    })
  }

  async remove(tenantId: string, id: string) {
    const row = await this.prisma.role.findFirst({ where: { id, tenantId } })
    if (!row) {
      throw new NotFoundException('Poste introuvable.')
    }
    const assigned = await this.prisma.userRole.count({ where: { roleId: id } })
    if (assigned > 0) {
      throw new ConflictException(
        'Impossible de supprimer : des employés sont encore associés à ce poste.',
      )
    }
    await this.prisma.role.delete({ where: { id } })
  }
}
