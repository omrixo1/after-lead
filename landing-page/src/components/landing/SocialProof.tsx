'use client'

import type { CSSProperties } from 'react'

import { ScrollReveal } from './reveal'

import { SOCIAL_PROOF_PARTNERS } from './social-proof-partners'

import './social-proof.css'

const PARTNER_COUNT = SOCIAL_PROOF_PARTNERS.length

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
  const marqueePartners = [...SOCIAL_PROOF_PARTNERS, ...SOCIAL_PROOF_PARTNERS]

  return (
    <ScrollReveal>
      <section
        className="social-proof overflow-hidden border-y border-border bg-background py-6 sm:py-7 md:py-8"
        aria-label="Integrations and partners"
        style={{ '--social-proof-count': PARTNER_COUNT } as CSSProperties}
      >
        <div className="social-proof__viewport relative">
          <div
            className="social-proof__edge social-proof__edge--start pointer-events-none absolute inset-y-0 start-0 z-10 w-10 bg-gradient-to-r from-[var(--marquee-fade)] to-transparent sm:w-24"
            aria-hidden
          />
          <div
            className="social-proof__edge social-proof__edge--end pointer-events-none absolute inset-y-0 end-0 z-10 w-10 bg-gradient-to-l from-[var(--marquee-fade)] to-transparent sm:w-24"
            aria-hidden
          />

          <div className="social-proof__track marquee-track">
            {marqueePartners.map((partner, i) => (
              <PartnerLogo
                key={`${partner.name}-${i}`}
                name={partner.name}
                src={partner.src}
              />
            ))}
          </div>
        </div>
      </section>
    </ScrollReveal>
  )
}
