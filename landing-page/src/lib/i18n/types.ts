export type Locale = 'fr' | 'en' | 'ar'

export function isLocale(value: string | null | undefined): value is Locale {
  return value === 'fr' || value === 'en' || value === 'ar'
}

export type Dictionary = {
  locale: Locale
  demoMailSubject: string
  nav: {
    features: string
    integrations: string
    pricing: string
    about: string
    login: string
    demo: string
    openMenu: string
    closeMenu: string
    mainNav: string
    mobileNav: string
    exploreSection: string
    languageSection: string
    getStartedSection: string
  }
  hero: {
    badge: string
    titleLine1: string
    titleLine2: string
    subtitle: string
    ctaPrimary: string
    ctaSecondary: string
    footnote: string
  }
  askAi: {
    eyebrow: string
    title: string
    subtitle: string
    inputLabel: string
    placeholders: string[]
    submitLabel: string
    hint: string
    chips: { label: string; prompt: string }[]
  }
  features: {
    subtitle: string
    title: string
    items: { title: string; description: string }[]
  }
  stats: {
    orders: string
    merchants: string
    satisfaction: string
    countries: string
  }
  testimonial: {
    eyebrow: string
    title: string
    body: string
  }
  showcase: {
    subtitle: string
    title: string
    items: { title: string; description: string }[]
    queue: {
      heading: string
      statuses: { toCall: string; confirmed: string; callback: string }
    }
    analytics: {
      roas: string
      fcr: string
      margin: string
      aov: string
    }
    fulfillment: {
      heading: string
      internal: string
      external: string
      center: string
      costInternal: string
      costExternal: string
      costCenter: string
    }
  }
  faq: {
    subtitle: string
    title: string
    items: { q: string; a: string }[]
  }
  pricing: {
    pageTitle: string
    pageSubtitle: string
    eyebrow: string
    billingHint: string
    recommended: string
    trust: [string, string, string]
    billing: { annual: string; monthly: string }
    perMonth: string
    billedYearly: string
    currency: string
    enterpriseCustom: {
      badge: string
      title: string
      subtitle: string
      priceLabel: string
      priceHint: string
      cta: string
      highlights: string[]
    }
    plans: {
      id: 'starter' | 'growth' | 'scale'
      badge: string | null
      badgeVariant: 'neutral' | 'save' | 'popular'
      name: string
      description: string
      monthlyPrice: number
      annualPrice: number
      compareAtPrice: number | null
      cta: string
      highlighted: boolean
      features: { label: string; included: boolean }[]
    }[]
  }
  cta: {
    title: string
    subtitle: string
    primary: string
    secondary: string
  }
  footer: {
    tagline: string
    product: string
    resources: string
    company: string
    legal: string
    features: string
    integrations: string
    pricing: string
    docs: string
    blog: string
    support: string
    about: string
    contact: string
    careers: string
    privacy: string
    terms: string
    dataDeletion: string
    copyright: string
    productBy: string
  }
  theme: {
    light: string
    dark: string
  }
  lang: {
    label: string
    fr: string
    en: string
    ar: string
    floatingBar: string
  }
}

export const LOCALES: { code: Locale; label: string; native: string }[] = [
  { code: 'fr', label: 'FR', native: 'Français' },
  { code: 'en', label: 'EN', native: 'English' },
  { code: 'ar', label: 'AR', native: 'العربية' },
]

export const DEFAULT_LOCALE: Locale = 'fr'
