/** Logos affichés dans le bandeau SocialProof (public/logos). */
export type SocialProofPartner = {
  name: string
  src: string
  /** Variante sombre : texte noir → blanc, couleurs de marque conservées. */
  srcDark?: string
  /** Logo horizontal (wordmark) : emplacement plus large dans le bandeau. */
  logoWide?: boolean
  /**
   * Raster avec texte/formes noires + couleurs de marque.
   * En dark : noir → blanc via filter (teintes préservées), pas d’invert total.
   */
  darkRecolorText?: boolean
}

export const SOCIAL_PROOF_PARTNERS = [
  {
    name: 'Shopify',
    src: '/logos/shopify.svg',
    srcDark: '/logos/shopify-dark.svg',
  },
  {
    name: 'WooCommerce',
    src: '/logos/woocommerce2.svg',
    logoWide: true,
    darkRecolorText: true,
  },
  {
    name: 'PrestaShop',
    src: '/logos/Prestashop.svg',
    srcDark: '/logos/prestashop-dark.svg',
    logoWide: true,
  },
  {
    name: 'Meta',
    src: '/logos/Meta_Platforms_Inc._logo.svg',
    srcDark: '/logos/meta-dark.svg',
    logoWide: true,
  },
  {
    name: 'Shipper',
    src: '/logos/shipper.market-logo-1.svg',
    srcDark: '/logos/shipper-dark.svg',
  },
  { name: 'Aramex', src: '/logos/aramex-logo.webp', darkRecolorText: true },
  { name: 'Intigo', src: '/logos/intigo-logo.png', darkRecolorText: true },
  {
    name: 'First Delivery',
    src: '/logos/first-delivery-logo.png',
    darkRecolorText: true,
  },
] as const satisfies readonly SocialProofPartner[]
