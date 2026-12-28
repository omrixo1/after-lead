import { displayProductTitle } from '../confirmation/confirmation.types'

/** List title for an order with no lines stays empty so the UI can show « — ». */
export function listLinesSummaryTitle(
  first:
    | {
        catalogTitle?: string | null
        title?: string | null
        variantTitle?: string | null
      }
    | undefined,
): string {
  if (!first) return ''
  return displayProductTitle(first.catalogTitle || first.title, first.variantTitle)
}
