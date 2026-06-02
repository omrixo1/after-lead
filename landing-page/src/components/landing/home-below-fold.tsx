'use client'

import { AskAfterLeadAi } from '@/components/landing/AskAfterLeadAi'
import { CtaSection } from '@/components/landing/CtaSection'
import { Faq } from '@/components/landing/Faq'
import { Features } from '@/components/landing/Features'
import { Showcase } from '@/components/landing/Showcase'
import { SocialProof } from '@/components/landing/SocialProof'
import { StatsBar } from '@/components/landing/StatsBar'
import { Testimonial } from '@/components/landing/Testimonial'

export function HomeBelowFold() {
  return (
    <>
      <SocialProof />
      <AskAfterLeadAi />
      <Features />
      <StatsBar />
      <Testimonial />
      <Showcase />
      <Faq />
      <CtaSection />
    </>
  )
}
