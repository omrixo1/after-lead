import type { Metadata } from 'next'
import dynamic from 'next/dynamic'

import { Footer } from '@/components/landing/Footer'
import { Hero } from '@/components/landing/Hero'
import { HomeBelowFoldLoader } from '@/components/landing/home-below-fold-loader'
import { JsonLd } from '@/components/landing/json-ld'
import { Navbar } from '@/components/landing/Navbar'
import { pageMetadata, SEO, webPageJsonLd } from '@/lib/seo'

const HomeBelowFold = dynamic(
  () => import('@/components/landing/home-below-fold').then((m) => ({ default: m.HomeBelowFold })),
  { loading: () => <HomeBelowFoldLoader /> },
)

export const metadata: Metadata = {
  ...pageMetadata({
    title: SEO.defaultTitle,
    description: SEO.defaultDescription,
    path: '/',
  }),
  keywords: [...SEO.keywords],
  openGraph: {
    title: 'After Lead — ERP e-commerce COD',
    description: 'La plateforme tout-en-un pour les e-commerçants COD du MENA.',
    url: 'https://afterlead.io',
    siteName: SEO.siteName,
    locale: SEO.locale,
    type: 'website',
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: 'After Lead — ERP e-commerce COD',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'After Lead — ERP e-commerce COD',
    description: 'La plateforme tout-en-un pour les e-commerçants COD du MENA.',
    images: ['/opengraph-image'],
  },
  alternates: {
    canonical: 'https://afterlead.io',
  },
}

export default function Home() {
  return (
    <>
      <JsonLd
        data={webPageJsonLd(SEO.defaultTitle, SEO.defaultDescription, '/')}
      />
      <Navbar />
      <main>
        <Hero />
        <div className="landing-below-fold">
          <HomeBelowFold />
        </div>
      </main>
      <Footer />
    </>
  )
}
