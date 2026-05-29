import type { Metadata } from 'next'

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

export const metadata: Metadata = pageMetadata({
  title: SEO.defaultTitle,
  description: SEO.defaultDescription,
  path: '/',
})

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
