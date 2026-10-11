import type {
  ProductStatus,
  StorePage,
  StorePageStatus,
  StorePageType,
  WebsiteStatus,
} from '@/dashboard/data/types'

export function productStatusFromApi(status: string): ProductStatus {
  return status === 'PUBLISHED' ? 'active' : 'draft'
}

export function productStatusToApi(status: ProductStatus): 'PUBLISHED' | 'DRAFT' {
  return status === 'active' ? 'PUBLISHED' : 'DRAFT'
}

export function websiteStatusFromApi(status: string): WebsiteStatus {
  return status === 'PUBLISHED' ? 'published' : 'draft'
}

export function pageStatusFromApi(status: string): StorePageStatus {
  return status === 'PUBLISHED' ? 'published' : 'draft'
}

export function pageTypeFromApi(type: string): StorePageType {
  return type === 'SYSTEM' ? 'system' : 'landing'
}

export function pageSystemKeyFromApi(
  key: string | null | undefined,
): StorePage['systemKey'] {
  if (key === 'home' || key === 'product' || key === 'cart' || key === 'collection') {
    return key
  }
  return undefined
}
