import type { Metadata } from 'next'

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ?? 'https://afterlead.io'

export const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ?? 'https://app.afterlead.io'

export const SITE_NAME = 'AfterLead'

export const SEO = {
  siteName: SITE_NAME,
  defaultTitle: 'AfterLead — ERP e-commerce COD pour le MENA',
  titleTemplate: '%s · AfterLead',
  defaultDescription:
    'Plateforme ERP tout-en-un pour e-commerçants Cash on Delivery : confirmations COD, livraisons, analytics ROAS/FCR, intégrations Shopify & Meta. Conçue pour le Maghreb et le MENA.',
  keywords: [
    'AfterLead',
    'ERP e-commerce',
    'COD',
    'cash on delivery',
    'e-commerce MENA',
    'Maghreb',
    'Tunisie',
    'confirmation commandes',
    'fulfillment',
    'ROAS',
    'FCR Meta',
    'Shopify',
    'Meta Ads',
    'logistique e-commerce',
  ],
  locale: 'fr_FR',
  alternateLocales: ['en_US', 'ar_TN'],
  twitterHandle: '@afterlead',
  contactEmail: 'contact@afterlead.io',
} as const

type PageMetaInput = {
  title: string
  description: string
  path: `/${string}` | '/'
  noIndex?: boolean
}

export function pageMetadata({ title, description, path, noIndex }: PageMetaInput): Metadata {
  const url = path === '/' ? SITE_URL : `${SITE_URL}${path}`

  return {
    title: path === '/' ? { absolute: title } : title,
    description,
    alternates: {
      canonical: url,
    },
    openGraph: {
      title,
      description,
      url,
      siteName: SEO.siteName,
      locale: SEO.locale,
      alternateLocale: [...SEO.alternateLocales],
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
    ...(noIndex
      ? { robots: { index: false, follow: false } }
      : {
          robots: {
            index: true,
            follow: true,
            googleBot: {
              index: true,
              follow: true,
              'max-image-preview': 'large',
              'max-snippet': -1,
              'max-video-preview': -1,
            },
          },
        }),
  }
}

export const rootMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SEO.defaultTitle,
    template: SEO.titleTemplate,
  },
  description: SEO.defaultDescription,
  applicationName: SEO.siteName,
  authors: [{ name: SEO.siteName, url: SITE_URL }],
  creator: SEO.siteName,
  publisher: SEO.siteName,
  category: 'technology',
  keywords: [...SEO.keywords],
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: SEO.locale,
    alternateLocale: [...SEO.alternateLocales],
    url: '/',
    siteName: SEO.siteName,
    title: SEO.defaultTitle,
    description: SEO.defaultDescription,
  },
  twitter: {
    card: 'summary_large_image',
    title: SEO.defaultTitle,
    description: SEO.defaultDescription,
    creator: SEO.twitterHandle,
  },
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
    shortcut: '/favicon.svg',
    apple: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
  },
  manifest: '/site.webmanifest',
  other: {
    'apple-mobile-web-app-title': SEO.siteName,
  },
}

export function organizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: SEO.siteName,
        url: SITE_URL,
        logo: `${SITE_URL}/favicon.svg`,
        email: SEO.contactEmail,
        sameAs: [],
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL,
        name: SEO.siteName,
        description: SEO.defaultDescription,
        publisher: { '@id': `${SITE_URL}/#organization` },
        inLanguage: ['fr', 'en', 'ar'],
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${SITE_URL}/#software`,
        name: SEO.siteName,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        url: APP_URL,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          description: 'Essai gratuit disponible',
        },
        description: SEO.defaultDescription,
        provider: { '@id': `${SITE_URL}/#organization` },
      },
    ],
  }
}

export function webPageJsonLd(title: string, description: string, path: `/${string}` | '/') {
  const url = path === '/' ? SITE_URL : `${SITE_URL}${path}`
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description,
    url,
    isPartOf: { '@id': `${SITE_URL}/#website` },
    inLanguage: 'fr',
  }
}
