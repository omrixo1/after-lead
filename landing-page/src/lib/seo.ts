import type { Metadata } from 'next'

import { LEGAL } from '@/lib/legal'

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ?? 'https://afterlead.io'

export const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ?? 'https://app.afterlead.io'

export const SITE_NAME = 'After Lead'

export const OG_IMAGE = {
  url: '/opengraph-image',
  width: 1200,
  height: 630,
  alt: 'After Lead — ERP e-commerce COD',
} as const

export const SEO = {
  siteName: SITE_NAME,
  defaultTitle: 'After Lead — Plateforme ERP e-commerce COD pour le MENA',
  titleTemplate: '%s · After Lead',
  defaultDescription:
    'After Lead unifie vos commandes, confirmations COD, livraisons et analytics en une seule plateforme. Intégration Shopify et Meta Ads. Conçu pour les marchands MENA.',
  keywords: [
    'ERP ecommerce',
    'cash on delivery',
    'COD Tunisie',
    'gestion commandes',
    'confirmation COD',
    'Shopify MENA',
    'analytics ecommerce',
    'afterlead',
    'After Lead',
  ],
  locale: 'fr_TN',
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
      canonical: path,
    },
    openGraph: {
      title,
      description,
      url,
      siteName: SEO.siteName,
      locale: SEO.locale,
      alternateLocale: [...SEO.alternateLocales],
      type: 'website',
      ...(path === '/'
        ? {
            images: [
              {
                url: OG_IMAGE.url,
                width: OG_IMAGE.width,
                height: OG_IMAGE.height,
                alt: OG_IMAGE.alt,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      ...(path === '/'
        ? {
            images: [OG_IMAGE.url],
          }
        : {}),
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
  authors: [{ name: LEGAL.companyName, url: SITE_URL }],
  creator: LEGAL.companyName,
  publisher: LEGAL.companyName,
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
    title: 'After Lead — ERP e-commerce COD',
    description: 'La plateforme tout-en-un pour les e-commerçants COD du MENA.',
    images: [
      {
        url: OG_IMAGE.url,
        width: OG_IMAGE.width,
        height: OG_IMAGE.height,
        alt: OG_IMAGE.alt,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'After Lead — ERP e-commerce COD',
    description: 'La plateforme tout-en-un pour les e-commerçants COD du MENA.',
    images: [OG_IMAGE.url],
    creator: SEO.twitterHandle,
  },
  icons: {
    icon: [
      { url: '/favicons/favicon-48x48.png', sizes: '48x48', type: 'image/png' },
      { url: '/favicons/favicon-96x96.png', sizes: '96x96', type: 'image/png' },
      { url: '/favicons/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicons/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicons/favicon.svg', type: 'image/svg+xml' },
    ],
    shortcut: '/favicons/favicon.ico',
    apple: [{ url: '/favicons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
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
        name: LEGAL.companyName,
        legalName: LEGAL.companyName,
        url: SITE_URL,
        logo: `${SITE_URL}/favicons/web-app-manifest-512x512.png`,
        email: SEO.contactEmail,
        address: {
          '@type': 'PostalAddress',
          streetAddress: "L'Aouina, Cité Aziza",
          addressLocality: 'La Marsa',
          addressRegion: 'Tunis',
          postalCode: '2046',
          addressCountry: 'TN',
        },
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
          priceCurrency: 'TND',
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
