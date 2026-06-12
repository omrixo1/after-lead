import { apiFetch } from '@/lib/api'
import type { SectionVariant, SectionVariantBlock } from '@/types/section-variant'

export type CreateSectionVariantInput = {
  sectionType: string
  label: string
  thumbnail?: string
  props: Record<string, unknown>
  blocks?: SectionVariantBlock[]
}

export async function fetchSectionVariants(
  sectionType: string,
): Promise<SectionVariant[]> {
  const q = encodeURIComponent(sectionType)
  return apiFetch<SectionVariant[]>(`/storefront/section-variants?type=${q}`)
}

export async function createSectionVariant(
  input: CreateSectionVariantInput,
): Promise<SectionVariant> {
  return apiFetch<SectionVariant>('/storefront/section-variants', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function deleteSectionVariant(id: string): Promise<void> {
  await apiFetch<void>(`/storefront/section-variants/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}
