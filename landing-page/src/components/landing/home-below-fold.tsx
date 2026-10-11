'use client'

import dynamic from 'next/dynamic'

import { Features } from '@/components/landing/Features'
import { StatsBar } from '@/components/landing/StatsBar'

const SocialProof = dynamic(() =>
  import('@/components/landing/SocialProof').then((m) => ({ default: m.SocialProof })),
)

const AskAfterLeadAi = dynamic(() =>
  import('@/components/landing/AskAfterLeadAi').then((m) => ({ default: m.AskAfterLeadAi })),
)

const Testimonial = dynamic(() =>
  import('@/components/landing/Testimonial').then((m) => ({ default: m.Testimonial })),
)

const Showcase = dynamic(() =>
  import('@/components/landing/Showcase').then((m) => ({ default: m.Showcase })),
)

const Faq = dynamic(() => import('@/components/landing/Faq').then((m) => ({ default: m.Faq })))

const CtaSection = dynamic(() =>
  import('@/components/landing/CtaSection').then((m) => ({ default: m.CtaSection })),
)

export function HomeBelowFold() {
  return (
    <>
      <div className="landing-below-fold-section">
        <SocialProof />
      </div>
      <div className="landing-below-fold-section">
        <AskAfterLeadAi />
      </div>
      <Features />
      <StatsBar />
      <div className="landing-below-fold-section">
        <Testimonial />
      </div>
      <div className="landing-below-fold-section">
        <Showcase />
      </div>
      <div className="landing-below-fold-section">
        <Faq />
      </div>
      <div className="landing-below-fold-section">
        <CtaSection />
      </div>
    </>
  )
}
