'use client'

import type { CSSProperties } from 'react'

import { cn } from '@/lib/cn'

import { ScrollReveal } from './reveal'

import {
  SOCIAL_PROOF_PARTNERS,
  type SocialProofPartner,
} from './social-proof-partners'

import './social-proof.css'

const PARTNER_COUNT = SOCIAL_PROOF_PARTNERS.length

function PartnerLogo({ partner }: { partner: SocialProofPartner }) {
  return (
    <span
      className={cn(
        'social-proof__item',
        partner.logoWide && 'social-proof__item--wide',
        partner.logoScale != null && 'social-proof__item--scaled',
      )}
      style={
        partner.logoScale != null
          ? ({
              '--social-proof-logo-scale': partner.logoScale,
            } as CSSProperties)
          : undefined
      }
    >
      <img
        src={partner.src}
        alt={partner.name}
        width={140}
        height={40}
        className={cn(
          'social-proof__logo',
          partner.srcDark && 'social-proof__logo--theme-light',
          partner.darkRecolorText &&
            !partner.srcDark &&
            'social-proof__logo--recolor-text',
        )}
        loading="lazy"
        decoding="async"
      />
      {partner.srcDark ? (
        <img
          src={partner.srcDark}
          alt=""
          aria-hidden
          width={140}
          height={40}
          className={cn('social-proof__logo', 'social-proof__logo--theme-dark')}
          loading="lazy"
          decoding="async"
        />
      ) : null}
    </span>
  )
}

export function SocialProof() {
  const marqueePartners = [...SOCIAL_PROOF_PARTNERS, ...SOCIAL_PROOF_PARTNERS]

  return (
    <ScrollReveal>
      <section
        className="social-proof overflow-hidden border-y border-border bg-background py-6 sm:py-7"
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
              <PartnerLogo key={`${partner.name}-${i}`} partner={partner} />
            ))}
          </div>
        </div>
      </section>
    </ScrollReveal>
  )
}
