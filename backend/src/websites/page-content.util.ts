import { BadRequestException } from '@nestjs/common'
import type { Prisma } from '@prisma/client'

export const MAX_PAGE_CONTENT_BYTES = 1_000_000

export type StoredPageContent = {
  sections: unknown[]
}

/** Normalise lecture (legacy templates wrapper → sections). */
export function normalizeStoredPageContent(value: unknown): StoredPageContent {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) {
    return { sections: [] }
  }
  const obj = value as Record<string, unknown>
  if (Array.isArray(obj.sections)) {
    return { sections: obj.sections }
  }
  if (Array.isArray(obj.templates) && obj.templates.length > 0) {
    const first = obj.templates[0] as { sections?: unknown[] }
    if (Array.isArray(first?.sections)) {
      return { sections: first.sections }
    }
  }
  return { sections: [] }
}

export function toPageContentJson(value: unknown): Prisma.InputJsonValue {
  if (value == null) {
    throw new BadRequestException('Le contenu de page est requis.')
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('Le contenu de page doit être un objet JSON.')
  }

  const obj = value as Record<string, unknown>
  if ('templates' in obj || 'activeTemplateId' in obj || 'theme' in obj) {
    throw new BadRequestException(
      'Le contenu de page doit être { sections } uniquement — pas de templates, activeTemplateId ni theme.',
    )
  }
  if (!Array.isArray(obj.sections)) {
    throw new BadRequestException('Le contenu de page doit contenir un tableau sections.')
  }

  let serialized: string
  try {
    serialized = JSON.stringify({ sections: obj.sections })
  } catch {
    throw new BadRequestException('Contenu de page JSON invalide.')
  }
  if (serialized.length > MAX_PAGE_CONTENT_BYTES) {
    throw new BadRequestException('Contenu de page trop volumineux (max 1 Mo).')
  }
  return { sections: obj.sections } as Prisma.InputJsonValue
}

export function clonePageContentJson(value: Prisma.JsonValue): Prisma.InputJsonValue {
  return normalizeStoredPageContent(value) as Prisma.InputJsonValue
}
