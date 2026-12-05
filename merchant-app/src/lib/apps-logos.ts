export const APP_LOGO_SRC: Record<string, string> = {
  shopify: '/apps/shopify.svg',
  woocommerce: '/apps/woocommerce.svg',
  youcan: '/apps/youcan.svg',
  prestashop: '/apps/prestashop.svg',
  google_sheets: '/apps/google-sheets.svg',
  'google-sheets': '/apps/google-sheets.svg',
  custom_api: '/apps/custom-api.svg',
  'custom-api': '/apps/custom-api.svg',
  intigo: '/apps/intigo.png',
  first_delivery: '/apps/carrier.svg',
  tunisia_express: '/apps/carrier.svg',
  aramex: '/apps/carrier.svg',
  internal: '/apps/carrier.svg',
  fulfillment_center: '/apps/carrier.svg',
  shipper: '/apps/shipper.svg?v=favicon',
}

export const APP_LOGO_BG: Record<string, string> = {
  shopify: 'bg-[#E8F5D8]',
  woocommerce: 'bg-[#F3EAF8]',
  youcan: 'bg-[#FFE8DE]',
  prestashop: 'bg-[#FCE4EF]',
  'google-sheets': 'bg-[#E6F4EA]',
  'custom-api': 'bg-[#FFEDE6]',
  intigo: 'bg-black',
  shipper: 'bg-[#7ddb40]',
}

export function appLogoSrc(key: string, fallback?: string) {
  return APP_LOGO_SRC[key] || fallback || APP_LOGO_SRC['custom-api']
}

export function appLogoBg(key: string) {
  return APP_LOGO_BG[key] || 'bg-neutral-100'
}
