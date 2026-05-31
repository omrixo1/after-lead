'use client'

import { useEffect, useRef } from 'react'

import { APP_LOGIN_URL } from '@/lib/landing'

import { HeroDashboardPanel } from './HeroDashboard'
import { useLocale } from './locale-provider'

import './hero-sui.css'

const GRAIN_BG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.45' numOctaves='6' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`

const GRAIN_BG_COARSE = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='280' height='280'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.95' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`

const HERO_HEADLINE = 'Scaling\u00A0e-commerce'

function HeroBackground() {
  return (
    <div className="hero-sui__bg" aria-hidden>
      <div className="hero-sui__color-overlay" />
      <div className="hero-sui__stage">
        <div className="hero-sui__ball hero-sui__ball--light" />
        <div className="hero-sui__ball hero-sui__ball--brand" />
        <div className="hero-sui__ball hero-sui__ball--dark" />
      </div>
      <div
        className="hero-sui__grain hero-sui__grain--fine"
        style={{
          backgroundImage: GRAIN_BG,
          backgroundSize: '64px 64px',
        }}
      />
      <div
        className="hero-sui__grain hero-sui__grain--coarse"
        style={{
          backgroundImage: GRAIN_BG_COARSE,
          backgroundSize: '112px 112px',
        }}
      />
    </div>
  )
}

function HeroImpactCopy() {
  const { t } = useLocale()

  return (
    <div className="hero-sui__content mx-auto flex w-full max-w-5xl flex-col items-center overflow-visible px-2 text-center sm:px-4">
      <p
        className="mb-8 font-display uppercase sm:mb-10"
        style={{
          fontSize: '11px',
          letterSpacing: '0.3em',
          color: 'rgba(255,255,255,0.45)',
        }}
      >
        Plateforme ERP · COD · MENA
      </p>

      <h1 className="hero-sui__headline">{HERO_HEADLINE}</h1>

      <p className="mx-auto mt-8 max-w-3xl text-[15px] leading-relaxed text-white/85 sm:mt-10 sm:text-base md:text-[17px]">
        {t.hero.subtitle}
      </p>

      <div className="mt-10 flex w-full max-w-md flex-col items-stretch gap-3 sm:mt-12 sm:max-w-none sm:flex-row sm:items-center sm:justify-center sm:gap-4">
        <a
          href={APP_LOGIN_URL}
          className="inline-flex min-h-11 items-center justify-center rounded-[6px] bg-[#0a0a0a] px-8 text-[15px] font-semibold text-white transition-opacity duration-200 hover:opacity-90 sm:w-auto"
        >
          {t.hero.ctaPrimary}
        </a>
        <a
          href="#demo"
          className="inline-flex min-h-11 items-center justify-center rounded-[6px] bg-white px-8 text-[15px] font-semibold text-[#0a0a0a] transition-opacity duration-200 hover:opacity-90 sm:w-auto"
        >
          {t.hero.ctaSecondary}
        </a>
      </div>
    </div>
  )
}

export function Hero() {
  const sectionRef = useRef<HTMLElement>(null)
  const demoRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const section = sectionRef.current
    const demo = demoRef.current
    if (!section || !demo) return

    const syncGradientEnd = () => {
      const sectionTop = section.getBoundingClientRect().top + window.scrollY
      const demoMid = demo.getBoundingClientRect().top + window.scrollY + demo.offsetHeight / 2
      section.style.setProperty('--hero-gradient-end', `${Math.max(demoMid - sectionTop, 0)}px`)
    }

    syncGradientEnd()

    const observer = new ResizeObserver(syncGradientEnd)
    observer.observe(demo)
    observer.observe(section)
    window.addEventListener('resize', syncGradientEnd)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', syncGradientEnd)
    }
  }, [])

  return (
    <section
      ref={sectionRef}
      className="hero-sui relative -mt-[calc(3rem+0.75rem)] overflow-x-clip pt-[calc(3rem+0.75rem)] sm:-mt-[calc(3.5rem+1rem)] sm:pt-[calc(3.5rem+1rem)]"
    >
      <HeroBackground />

      <div className="hero-sui__gradient-zone relative z-10 mx-auto max-w-[1200px] overflow-visible px-4 sm:px-6">
        <div className="relative z-10 flex min-h-[78svh] flex-col items-center justify-center overflow-visible text-center sm:min-h-[80svh]">
          <div className="-translate-y-[5vh] sm:-translate-y-[6vh]">
            <HeroImpactCopy />
          </div>
        </div>

        <div
          ref={demoRef}
          id="demo"
          className="hero-sui__dashboard relative z-10 -mt-20 pb-16 pt-0 sm:-mt-28 sm:pb-24 md:-mt-32 md:pb-32"
        >
          <HeroDashboardPanel scrollTargetRef={sectionRef} />
        </div>
      </div>
    </section>
  )
}
