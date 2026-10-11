import type { CodConfirmationStatus, ShopifyOrder } from '@/lib/shopify-api'

export type CodRowActions = {
  updateStatus: (order: ShopifyOrder, status: CodConfirmationStatus) => void
  openConfirmOrderModal: (order: ShopifyOrder) => void
  openScheduleCallbackModal: (order: ShopifyOrder) => void
  openDisqualifyModal: (order: ShopifyOrder) => void
  openOrderDetails: (order: ShopifyOrder) => void
  toggleCustomerBlacklist: (order: ShopifyOrder, phone: string, next: boolean) => Promise<void>
  scheduleStockPreviewWarm: (order: ShopifyOrder) => void
  applyCallCapDisqualify: (order: ShopifyOrder) => void
}
