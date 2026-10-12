export const APP_LOGO_SRC: Record<string, string> = {
  shopify: '/apps/shopify.svg',
  woocommerce: '/apps/woocommerce.svg',
  youcan: '/apps/youcan.png',
  prestashop: '/apps/prestashop.svg',
  'google-sheets': '/apps/google-sheets.svg',
  'custom-api': '/apps/custom-api.svg',
}

export const APP_LOGO_BG: Record<string, string> = {
  shopify: 'bg-[#E8F5D8]',
  woocommerce: 'bg-[#F3EAF8]',
  youcan: 'bg-[#FFE8DE]',
  prestashop: 'bg-[#FCE4EF]',
  'google-sheets': 'bg-[#E6F4EA]',
  'custom-api': 'bg-[#FFEDE6]',
}

export function appLogoSrc(key: string, fallback?: string) {
  return APP_LOGO_SRC[key] || fallback || APP_LOGO_SRC['custom-api']
}

export function appLogoBg(key: string) {
  return APP_LOGO_BG[key] || 'bg-neutral-100'
}
