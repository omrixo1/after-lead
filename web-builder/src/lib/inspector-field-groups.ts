import type { FieldSchema } from '@/types'

export type ContentFieldGroups = {
  main: FieldSchema[]
  lists: FieldSchema[]
  cta: FieldSchema[]
  media: FieldSchema[]
}

function isCtaField(field: FieldSchema): boolean {
  return /cta|button/i.test(field.key)
}

function isListRelatedField(field: FieldSchema): boolean {
  return field.type === 'list' || /bullet|item|testimonial|slide/i.test(field.key)
}

/** Regroupe les champs contenu pour l’inspecteur (style Shopify). */
export function groupContentFields(fields: FieldSchema[]): ContentFieldGroups {
  const main: FieldSchema[] = []
  const lists: FieldSchema[] = []
  const cta: FieldSchema[] = []
  const media: FieldSchema[] = []

  for (const field of fields) {
    if (field.type === 'image') {
      media.push(field)
    } else if (field.type === 'list' || isListRelatedField(field)) {
      lists.push(field)
    } else if (isCtaField(field)) {
      cta.push(field)
    } else {
      main.push(field)
    }
  }

  return { main, lists, cta, media }
}
