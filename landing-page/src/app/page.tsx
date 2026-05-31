import type { Metadata } from 'next'

import { AskAfterLeadAi } from '@/components/landing/AskAfterLeadAi'
import { CtaSection } from '@/components/landing/CtaSection'
import { Faq } from '@/components/landing/Faq'
import { Features } from '@/components/landing/Features'
import { Footer } from '@/components/landing/Footer'
import { Hero } from '@/components/landing/Hero'
import { JsonLd } from '@/components/landing/json-ld'
import { Navbar } from '@/components/landing/Navbar'
import { Showcase } from '@/components/landing/Showcase'
import { SocialProof } from '@/components/landing/SocialProof'
import { StatsBar } from '@/components/landing/StatsBar'
import { Testimonial } from '@/components/landing/Testimonial'
import { pageMetadata, SEO, webPageJsonLd } from '@/lib/seo'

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
        <SocialProof />
        <AskAfterLeadAi />
        <Features />
        <span id="integrations" className="sr-only" />
        <StatsBar />
        <Testimonial />
        <Showcase />
        <Faq />
        <CtaSection />
      </main>
      <Footer />
    </>
  )
}
