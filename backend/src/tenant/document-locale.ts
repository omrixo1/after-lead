import type { PrismaService } from '../prisma/prisma.service'

export const DOCUMENT_LOCALES = ['fr', 'en', 'ar'] as const

export type DocumentLocale = (typeof DOCUMENT_LOCALES)[number]

export function normalizeDocumentLocale(value: string | null | undefined): DocumentLocale {
  return (DOCUMENT_LOCALES as readonly string[]).includes(value ?? '') ? (value as DocumentLocale) : 'fr'
}

/** Langue des documents imprimés (défaut fr, sans créer de ligne TenantCompany). */
export async function readDocumentLocale(
  prisma: Pick<PrismaService, 'tenantCompany'>,
  tenantId: string,
): Promise<DocumentLocale> {
  const row = await prisma.tenantCompany.findUnique({
    where: { tenantId },
    select: { documentLocale: true },
  })
  return normalizeDocumentLocale(row?.documentLocale)
}
