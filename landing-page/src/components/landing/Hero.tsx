'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { getAppLoginUrl } from '@/lib/app-url'
import { LANDING_BTN_RADIUS } from '@/lib/landing-radius'

import { AppNavLink } from './app-nav-link'

import { HeroDashboardPanel } from './HeroDashboard'
import { useLocale } from './locale-provider'

import './hero-sui.css'

const GRAIN_BG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.45' numOctaves='6' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`

const GRAIN_BG_COARSE = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='280' height='280'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.95' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`

function HeroTitle({ line1, line2 }: { line1: string; line2: string }) {
  const second = line2.trim()
  const desktopText = second ? `${line1}\u00A0${second}` : line1.replace(/\s+/g, '\u00A0')

  if (second) {
    return (
      <>
        <span className="hero-sui__headline-mobile">
          <span className="hero-sui__headline-line">{line1}</span>
          <span className="hero-sui__headline-line">{second}</span>
        </span>
        <span className="hero-sui__headline-desktop">{desktopText}</span>
      </>
    )
  }

  const words = line1.trim().split(/\s+/).filter(Boolean)
  if (words.length < 2) {
    return <span className="hero-sui__headline-desktop">{line1}</span>
  }
  const last = words.pop()!
  const first = words.join(' ')
  return (
    <>
      <span className="hero-sui__headline-mobile">
        <span className="hero-sui__headline-line">{first}</span>
        <span className="hero-sui__headline-line">{last}</span>
      </span>
      <span className="hero-sui__headline-desktop">{`${first}\u00A0${last}`}</span>
    </>
  )
}

function HeroBackground({ lite }: { lite?: boolean }) {
  return (
    <div className="hero-sui__bg" aria-hidden>
      <div className="hero-sui__paint-wrap">
        <div className="hero-sui__paint">
          <div className="hero-sui__color-overlay" />
          <div className="hero-sui__stage">
            <div className="hero-sui__ball hero-sui__ball--light" />
            <div className="hero-sui__ball hero-sui__ball--brand" />
            <div className="hero-sui__ball hero-sui__ball--dark" />
          </div>
          {!lite ? (
            <>
              <div
                className="hero-sui__grain hero-sui__grain--fine"
                style={{
                  backgroundImage: GRAIN_BG,
                  backgroundSize: '64px 64px',
                }}
              />
              <div
                className="hero-sui__grain hero-sui__grain--coarse max-md:hidden"
                style={{
                  backgroundImage: GRAIN_BG_COARSE,
                  backgroundSize: '112px 112px',
                }}
              />
            </>
          ) : (
            <div
              className="hero-sui__grain hero-sui__grain--fine opacity-60"
              style={{
                backgroundImage: GRAIN_BG,
                backgroundSize: '80px 80px',
              }}
            />
          )}
        </div>
      </div>
    </div>
  )
}

function prefersSimpleWave(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const isSafari = /Safari/i.test(ua) && !/Chrome|CriOS|Chromium|Edg|OPR|FxiOS|Android/i.test(ua)
  return isIOS || isSafari
}

function HeroImpactCopy() {
  const { t } = useLocale()

  return (
    <div className="hero-sui__content mx-auto flex w-full max-w-5xl flex-col items-center px-1 text-center sm:max-w-[min(100%,75rem)] sm:px-4">
      <p className="hero-sui__copy-badge hero-sui__copy-item mb-5 max-w-[18rem] font-display text-[10px] uppercase leading-snug tracking-[0.14em] text-white/45 sm:mb-10 sm:max-w-none sm:text-[11px] sm:tracking-[0.3em]">
        {t.hero.badge}
      </p>

      <h1 className="hero-sui__copy-headline hero-sui__copy-item hero-sui__headline">
        <HeroTitle line1={t.hero.titleLine1} line2={t.hero.titleLine2} />
      </h1>

      <p className="hero-sui__copy-sub hero-sui__copy-item mx-auto mt-5 max-w-[22rem] text-[14px] leading-[1.55] text-white/85 sm:mt-10 sm:max-w-3xl sm:text-base md:text-[17px]">
        {t.hero.subtitle}
      </p>

      <div className="hero-sui__copy-cta mt-7 flex w-full max-w-[20rem] flex-col gap-2.5 sm:mt-12 sm:max-w-none sm:flex-row sm:items-center sm:justify-center sm:gap-4">
        <AppNavLink
          href={getAppLoginUrl()}
          className={`hero-sui__copy-cta-btn inline-flex min-h-12 w-full items-center justify-center ${LANDING_BTN_RADIUS} bg-[#0a0a0a] px-5 text-[14px] font-semibold text-white hover:brightness-110 active:scale-[0.98] sm:min-h-11 sm:w-auto sm:px-8 sm:text-[15px]`}
        >
          {t.hero.ctaPrimary}
        </AppNavLink>
        <AppNavLink
          href="#demo"
          className={`hero-sui__copy-cta-btn inline-flex min-h-12 w-full items-center justify-center ${LANDING_BTN_RADIUS} bg-white px-5 text-[14px] font-semibold text-[#0a0a0a] hover:brightness-95 active:scale-[0.98] sm:min-h-11 sm:w-auto sm:px-8 sm:text-[15px]`}
        >
          {t.hero.ctaSecondary}
        </AppNavLink>
      </div>
    </div>
  )
}

function shouldSkipHeroIntro(): boolean {
  if (typeof window === 'undefined') return true
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true
  if (window.matchMedia('(max-width: 767px)').matches) return true
  if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) return true
  return prefersSimpleWave()
}

export function Hero() {
  const sectionRef = useRef<HTMLElement>(null)
  const demoRef = useRef<HTMLDivElement>(null)
  const [waveState, setWaveState] = useState<'pending' | 'playing' | 'done'>('pending')
  const [safariWave, setSafariWave] = useState(false)
  const [heroLite, setHeroLite] = useState(true)

  useLayoutEffect(() => {
    const skipIntro = shouldSkipHeroIntro()
    setHeroLite(skipIntro)
    setSafariWave(prefersSimpleWave())
    setWaveState(skipIntro ? 'done' : 'playing')
  }, [])

  useEffect(() => {
    if (waveState !== 'playing') return
    const waveTarget = safariWave
      ? sectionRef.current?.querySelector('.hero-sui__paint-wrap')
      : sectionRef.current?.querySelector('.hero-sui__paint')
    if (!(waveTarget instanceof HTMLElement)) return

    const finishWave = () => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setWaveState('done'))
      })
    }

    const onWaveEnd = (event: AnimationEvent) => {
      const name = event.animationName
      if (name === 'hero-sui-wave-in' || name === 'hero-sui-wrap-reveal') {
        finishWave()
      }
    }

    const fallbackMs = safariWave ? 1600 : 1500
    const fallback = window.setTimeout(finishWave, fallbackMs)

    waveTarget.addEventListener('animationend', onWaveEnd)
    waveTarget.addEventListener('webkitAnimationEnd', onWaveEnd as EventListener)
    return () => {
      window.clearTimeout(fallback)
      waveTarget.removeEventListener('animationend', onWaveEnd)
      waveTarget.removeEventListener('webkitAnimationEnd', onWaveEnd as EventListener)
    }
  }, [waveState, safariWave])

  useEffect(() => {
    if (heroLite) return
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
  }, [heroLite])

  const wavePlaying = waveState === 'playing'
  const waveReady = waveState !== 'pending'

  return (
    <section
      ref={sectionRef}
      className={`hero-sui relative -mt-[calc(3rem+0.75rem)] overflow-x-clip pt-[calc(3rem+0.75rem)] sm:-mt-[calc(3.5rem+1rem)] sm:pt-[calc(3.5rem+1rem)]${wavePlaying ? ' hero-sui--intro' : ''}${waveState === 'done' ? ' hero-sui--intro-done' : ''}${waveReady ? ' hero-sui--intro-ready' : ''}${safariWave ? ' hero-sui--wave-simple' : ''}`}
    >
      <HeroBackground lite={heroLite} />

      <div className="hero-sui__gradient-zone hero-sui__foreground relative z-10 mx-auto max-w-[1200px] overflow-visible px-4 sm:px-6">
        <div className="hero-sui__copy-stage relative z-10 flex flex-col items-center justify-center pb-8 text-center sm:min-h-[80svh] sm:py-12">
          <div className="hero-sui__copy-lift">
            <HeroImpactCopy />
          </div>
        </div>

        <div
          ref={demoRef}
          id="demo"
          className="hero-sui__dashboard relative z-10 -mt-4 pb-10 pt-2 sm:-mt-28 sm:pb-24 sm:pt-0 md:-mt-32 md:pb-32"
        >
          <HeroDashboardPanel />
        </div>
      </div>
    </section>
  )
}
