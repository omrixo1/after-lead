'use client'

import { useLandingMotionEnabled } from '@/lib/landing-motion'

import { ScrollReveal } from './reveal'

import { SOCIAL_PROOF_PARTNERS } from './social-proof-partners'

import './social-proof.css'

function PartnerLogo({ name, src }: { name: string; src: string }) {
  return (
    <span className="social-proof__item">
      <img
        src={src}
        alt={name}
        width={140}
        height={40}
        className="social-proof__logo"
        loading="lazy"
        decoding="async"
      />
    </span>
  )
}

export function SocialProof() {
  const motionEnabled = useLandingMotionEnabled()
  const marqueePartners = [...SOCIAL_PROOF_PARTNERS, ...SOCIAL_PROOF_PARTNERS]

  return (
    <ScrollReveal>
      <section
        className="social-proof overflow-hidden border-y border-border bg-background py-6 sm:py-7 md:py-8"
        aria-label="Integrations and partners"
      >
        <div className="relative">
          <div
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-[var(--marquee-fade)] to-transparent sm:w-24"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-[var(--marquee-fade)] to-transparent sm:w-24"
            aria-hidden
          />

          {!motionEnabled ? (
            <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-5 px-4 sm:gap-x-12">
              {SOCIAL_PROOF_PARTNERS.map((partner) => (
                <PartnerLogo key={partner.name} name={partner.name} src={partner.src} />
              ))}
            </div>
          ) : (
            <div className="flex w-max items-center marquee-track">
              {marqueePartners.map((partner, i) => (
                <PartnerLogo
                  key={`${partner.name}-${i}`}
                  name={partner.name}
                  src={partner.src}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </ScrollReveal>
  )
}
