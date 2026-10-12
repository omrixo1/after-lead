import { BadRequestException, Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'

import type { UpdatePlatformCompanyDto } from './dto/update-platform-company.dto'

const COMPANY_ID = 'platform'

function clean(value: string | undefined) {
  return value?.trim() ?? ''
}

function cleanVat(value: string | undefined) {
  const raw = value?.trim().replace(',', '.') ?? ''
  if (!raw) return ''
  const rate = Number(raw)
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw new BadRequestException('Le taux de TVA doit être compris entre 0 et 100.')
  }
  return String(rate)
}

function cleanLogo(value: string | undefined) {
  const raw = value?.trim() ?? ''
  if (!raw) return ''
  if (!raw.startsWith('data:image/')) {
    throw new BadRequestException('Le logo doit être une image.')
  }
  return raw
}

@Injectable()
export class PlatformCompanyService {
  constructor(private readonly prisma: PrismaService) {}

  get() {
    return this.prisma.platformCompany.upsert({
      where: { id: COMPANY_ID },
      create: { id: COMPANY_ID },
      update: {},
    })
  }

  update(dto: UpdatePlatformCompanyDto) {
    const data = {
      legalName: clean(dto.legalName),
      email: clean(dto.email),
      phone: clean(dto.phone),
      phone2: clean(dto.phone2),
      taxId: clean(dto.taxId),
      vatRate: cleanVat(dto.vatRate),
      currency: clean(dto.currency).toUpperCase() || 'TND',
      addressLine: clean(dto.addressLine),
      postalCode: clean(dto.postalCode),
      city: clean(dto.city),
      country: clean(dto.country),
      logo: cleanLogo(dto.logo),
    }
    return this.prisma.platformCompany.upsert({
      where: { id: COMPANY_ID },
      create: { id: COMPANY_ID, ...data },
      update: data,
    })
  }
}
