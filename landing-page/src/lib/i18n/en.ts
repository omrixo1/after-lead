import type { Dictionary } from './types'

export const en: Dictionary = {
  locale: 'en',
  demoMailSubject: 'AfterLead demo request',
  nav: {
    features: 'Features',
    integrations: 'Integrations',
    pricing: 'Pricing',
    about: 'About',
    login: 'Sign in',
    demo: 'Request a demo',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    mainNav: 'Main navigation',
    mobileNav: 'Mobile navigation',
    exploreSection: 'Explore',
    languageSection: 'Language',
    getStartedSection: 'Get started',
  },
  hero: {
    badge: 'E-commerce · Scaling · MENA',
    titleLine1: 'Scaling',
    titleLine2: 'e-commerce',
    subtitle:
      'AfterLead unifies orders, operations, analytics, and finance — a rigorous stack for brands moving to the next level.',
    ctaPrimary: 'Start for free',
    ctaSecondary: 'See the demo',
    footnote:
      'Growing e-commerce brands deserve a stack as rigorous as a SaaS company. Confirmations, deliveries, Shopify & Meta integrations — one system built for the Maghreb and beyond.',
  },
  askAi: {
    eyebrow: 'After Lead AI',
    title: 'What can After Lead AI help with?',
    subtitle:
      'Ask in plain language — ROAS, COD confirmations, deliveries, margin. After Lead AI reads your operational data.',
    inputLabel: 'Ask After Lead AI a question',
    placeholders: [
      'Compare my Meta ROAS to actual deliveries over 30 days…',
      'Prioritize my COD queue — which orders should I confirm first?',
      'Which carrier costs me the most per delivered parcel?',
      'Summarize margin by Meta campaign this week',
    ],
    submitLabel: 'Send question',
    hint: 'Enter to send · Shift+Enter for a new line',
    chips: [
      {
        label: 'ROAS & Meta',
        prompt: 'Compare my Meta ROAS to actual deliveries over 30 days…',
      },
      {
        label: 'COD queue',
        prompt: 'Prioritize my COD queue — which orders should I confirm first?',
      },
      {
        label: 'Carriers',
        prompt: 'Which carrier costs me the most per delivered parcel?',
      },
      {
        label: 'Margin',
        prompt: 'Summarize margin by Meta campaign this week',
      },
    ],
  },
  features: {
    subtitle: 'Features',
    title: 'Everything your team needs.',
    items: [
      {
        title: 'COD confirmation',
        description: 'Call queue, customer history, and qualification — in one unified flow.',
      },
      {
        title: 'Pack & Pick',
        description: 'From warehouse to customer — prep, assignment, and tracking.',
      },
      {
        title: 'Delivery',
        description: 'In-house, carrier, or fulfillment center — one cockpit.',
      },
      {
        title: 'Analytics',
        description: 'True ROAS, Meta FCR, and margin — on your COD data.',
      },
      {
        title: 'Integrations',
        description: 'Shopify, Meta Ads — connected in a few clicks.',
      },
      {
        title: 'Finance & HR',
        description: 'Costs, compensation, and profitability — consolidated.',
      },
    ],
  },
  stats: {
    orders: 'Orders processed / month',
    merchants: 'Active merchants',
    satisfaction: 'Satisfaction rate',
    countries: 'Countries covered',
  },
  testimonial: {
    eyebrow: 'Why AfterLead',
    title: 'E-commerce is not run like a traditional store.',
    body: 'Confirmations, returns, delivery costs, and Meta performance — everything is connected. AfterLead centralizes these flows so you decide with reliable numbers, not scattered exports.',
  },
  showcase: {
    subtitle: 'Product',
    title: 'One platform for all your operational flows.',
    items: [
      {
        title: 'Confirm faster, lose less.',
        description:
          'Your agent team gets an optimized confirmation queue with statuses, callbacks, and call history.',
      },
      {
        title: 'Analytics you can finally trust.',
        description:
          'ROAS based on actual deliveries, Meta FCR by campaign, margin after COGS and fulfillment.',
      },
      {
        title: 'Fulfillment that fits your model.',
        description:
          'In-house delivery, external carrier, or fulfillment center — configure costs and track performance by mode.',
      },
    ],
    queue: {
      heading: 'Confirmation queue',
      statuses: { toCall: 'To call', confirmed: 'Confirmed', callback: 'Callback 2pm' },
    },
    analytics: {
      roas: 'True ROAS',
      fcr: 'Meta FCR',
      margin: 'Contrib. margin',
      aov: 'Avg. order',
    },
    fulfillment: {
      heading: 'Fulfillment modes',
      internal: 'In-house',
      external: 'External',
      center: 'Fulfillment center',
      costInternal: '4.2 TND / parcel',
      costExternal: '6.8 TND / parcel',
      costCenter: '9.1 TND / parcel',
    },
  },
  faq: {
    subtitle: 'FAQ',
    title: 'Frequently asked questions',
    items: [
      {
        q: 'Is AfterLead compatible with Shopify?',
        a: 'Yes. Connect your Shopify store in a few clicks to sync orders, statuses, and inventory.',
      },
      {
        q: 'How does COD confirmation work?',
        a: 'Your agents get a prioritized call queue with customer history, attempts, and qualification reasons.',
      },
      {
        q: 'Can I manage multiple countries?',
        a: 'AfterLead supports multi-country with currencies, carriers, and delivery rules per market.',
      },
      {
        q: 'Is there a free trial?',
        a: 'Yes, you can start for free and invite your team without a credit card.',
      },
    ],
  },
  cta: {
    title: 'Grow your e-commerce business with AfterLead.',
    subtitle: 'Join MENA merchants running e-commerce with precision.',
    primary: 'Start for free',
    secondary: 'Contact the team',
  },
  footer: {
    tagline: 'E-commerce ERP for MENA',
    product: 'Product',
    resources: 'Resources',
    company: 'Company',
    legal: 'Legal',
    features: 'Features',
    integrations: 'Integrations',
    pricing: 'Pricing',
    docs: 'Documentation',
    blog: 'Blog',
    support: 'Support',
    about: 'About',
    contact: 'Contact',
    careers: 'Careers',
    privacy: 'Privacy',
    terms: 'Terms',
    dataDeletion: 'Data deletion',
    copyright: '© 2026 Flow creative',
    productBy: 'After Lead is published by',
  },
  theme: {
    light: 'Switch to light theme',
    dark: 'Switch to dark theme',
  },
  lang: {
    label: 'Choose language',
    fr: 'Français',
    en: 'English',
    ar: 'العربية',
    floatingBar: 'Language and theme',
  },
}
