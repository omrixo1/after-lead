import type { Dictionary } from './types'

export const fr: Dictionary = {
  locale: 'fr',
  demoMailSubject: 'Demande de démo AfterLead',
  nav: {
    features: 'Fonctionnalités',
    integrations: 'Intégrations',
    pricing: 'Tarifs',
    about: 'À propos',
    login: 'Se connecter',
    demo: 'Demander une démo',
    openMenu: 'Ouvrir le menu',
    closeMenu: 'Fermer le menu',
    mainNav: 'Navigation principale',
    mobileNav: 'Navigation mobile',
    exploreSection: 'Découvrir',
    languageSection: 'Langue',
    getStartedSection: 'Commencer',
  },
  hero: {
    badge: 'Plateforme ERP · COD · MENA',
    titleLine1: 'Scaling',
    titleLine2: 'e-commerce',
    subtitle:
      'AfterLead unifie commandes, opérations, analytics et finance — une stack rigoureuse pour les marques qui passent à l’échelle.',
    ctaPrimary: 'Démarrer gratuitement',
    ctaSecondary: 'Voir la démo',
    footnote:
      'Nous croyons qu’un e-commerce en croissance mérite une stack aussi rigoureuse qu’une entreprise SaaS. Confirmations, livraisons, intégrations Shopify & Meta — un seul système, pensé pour le Maghreb et au-delà.',
  },
  askAi: {
    eyebrow: 'After Lead AI',
    title: 'Comment After Lead AI peut vous aider ?',
    subtitle:
      'Posez une question en langage naturel — ROAS, confirmations COD, livraisons, marge. After Lead AI lit vos données opérationnelles.',
    inputLabel: 'Posez une question à After Lead AI',
    placeholders: [
      'Compare mon ROAS Meta à mes livraisons réelles sur 30 jours…',
      'Priorise ma file COD : quelles commandes confirmer en premier ?',
      'Quel transporteur me coûte le plus cher par colis livré ?',
      'Résume la marge par campagne Meta cette semaine',
    ],
    submitLabel: 'Envoyer la question',
    hint: 'Entrée pour envoyer · Shift+Entrée pour un retour à la ligne',
    chips: [
      {
        label: 'ROAS & Meta',
        prompt: 'Compare mon ROAS Meta à mes livraisons réelles sur 30 jours…',
      },
      {
        label: 'File COD',
        prompt: 'Priorise ma file COD : quelles commandes confirmer en premier ?',
      },
      {
        label: 'Transporteurs',
        prompt: 'Quel transporteur me coûte le plus cher par colis livré ?',
      },
      {
        label: 'Marge',
        prompt: 'Résume la marge par campagne Meta cette semaine',
      },
    ],
  },
  features: {
    subtitle: 'Fonctionnalités',
    title: 'Tout ce dont votre équipe a besoin.',
    items: [
      {
        title: 'Confirmation COD',
        description: "File d'appels, historique client et qualification — en un flux unique.",
      },
      {
        title: 'Pack & Pick',
        description: "De l'entrepôt au client — préparation, assignation, suivi.",
      },
      {
        title: 'Livraison',
        description: 'Interne, transporteur ou fulfillment center — un seul cockpit.',
      },
      {
        title: 'Analytics',
        description: 'ROAS réel, FCR Meta et marge — sur vos données COD.',
      },
      {
        title: 'Intégrations',
        description: 'Shopify, Meta Ads — connectées en quelques clics.',
      },
      {
        title: 'Finance & RH',
        description: 'Coûts, rémunération et rentabilité — consolidés.',
      },
    ],
  },
  stats: {
    orders: 'Commandes traitées / mois',
    merchants: 'Marchands actifs',
    satisfaction: 'Taux de satisfaction',
    countries: 'Pays couverts',
  },
  testimonial: {
    eyebrow: 'Pourquoi AfterLead',
    title: 'Le e-commerce ne se pilote pas comme une boutique classique.',
    body: 'Confirmations, retours, coûts de livraison et performance Meta — tout est lié. AfterLead centralise ces flux pour que vous décidez sur des chiffres fiables, pas sur des exports éparpillés.',
  },
  showcase: {
    subtitle: 'Produit',
    title: 'Une plateforme, tous vos flux opérationnels.',
    items: [
      {
        title: 'Confirmez plus vite, perdez moins.',
        description:
          "Votre équipe d'agents dispose d'une file de confirmation optimisée avec statuts, rappels et historique d'appels.",
      },
      {
        title: 'Vos analytics enfin exacts.',
        description:
          'ROAS calculé sur les livraisons réelles, FCR par campagne Meta, marge après COGS et fulfillment.',
      },
      {
        title: 'Fulfillment adapté à votre modèle.',
        description:
          'Livraison interne, transporteur externe ou fulfillment center — configurez les coûts et suivez la performance par mode.',
      },
    ],
    queue: {
      heading: 'File de confirmation',
      statuses: { toCall: 'À appeler', confirmed: 'Confirmée', callback: 'Rappel 14h' },
    },
    analytics: {
      roas: 'ROAS réel',
      fcr: 'FCR Meta',
      margin: 'Marge contrib.',
      aov: 'Panier moyen',
    },
    fulfillment: {
      heading: 'Modes fulfillment',
      internal: 'Interne',
      external: 'Externe',
      center: 'Fulfillment center',
      costInternal: '4,2 TND / colis',
      costExternal: '6,8 TND / colis',
      costCenter: '9,1 TND / colis',
    },
  },
  faq: {
    subtitle: 'FAQ',
    title: 'Questions fréquentes',
    items: [
      {
        q: 'AfterLead est-il compatible avec Shopify ?',
        a: 'Oui. Connectez votre boutique Shopify en quelques clics pour synchroniser commandes, statuts et inventaire.',
      },
      {
        q: 'Comment fonctionne la confirmation COD ?',
        a: "Vos agents reçoivent une file d'appels priorisée avec historique client, tentatives et motifs de qualification.",
      },
      {
        q: 'Puis-je gérer plusieurs pays ?',
        a: 'AfterLead supporte le multi-pays avec devises, transporteurs et règles de livraison par marché.',
      },
      {
        q: 'Y a-t-il un essai gratuit ?',
        a: 'Oui, vous pouvez démarrer gratuitement et inviter votre équipe sans carte bancaire.',
      },
    ],
  },
  pricing: {
    pageTitle: 'Tarifs',
    pageSubtitle: 'Des offres transparentes pour les équipes e-commerce COD — évoluez à votre rythme.',
    eyebrow: 'Offres',
    billingHint: 'Économisez jusqu’à 27 % en facturation annuelle',
    recommended: 'Recommandé',
    trust: ['Sans carte bancaire', 'Essai gratuit 7 jours', 'Résiliation à tout moment'],
    billing: { annual: 'Annuel', monthly: 'Mensuel' },
    perMonth: '/ mois (USD)',
    billedYearly: 'facturé annuellement',
    currency: 'USD',
    plans: [
      {
        id: 'starter',
        badge: 'Starter',
        badgeVariant: 'neutral',
        name: 'Starter',
        description:
          'Les outils essentiels pour confirmer vos commandes COD et gérer une petite équipe. Idéal pour démarrer.',
        monthlyPrice: 39,
        annualPrice: 29,
        compareAtPrice: null,
        cta: 'Démarrer gratuitement',
        highlighted: false,
        features: [
          { label: 'File de confirmation COD', included: true },
          { label: 'Commandes & fiches clients', included: true },
          { label: 'Reporting de base', included: true },
          { label: 'Jusqu’à 10 membres d’équipe', included: true },
          { label: 'Workflow Pack & Pick', included: false },
          { label: 'Cockpit livraison', included: false },
          { label: 'Analytics ROAS & marge', included: false },
          { label: 'Intégration Meta Ads', included: false },
          { label: 'Module Finance & RH', included: false },
        ],
      },
      {
        id: 'growth',
        badge: '−27 %',
        badgeVariant: 'save',
        name: 'Growth',
        description:
          'Une stack complète pour les équipes en croissance — confirmations, fulfillment et analytics réunis.',
        monthlyPrice: 67,
        annualPrice: 49,
        compareAtPrice: 67,
        cta: 'Essai gratuit 7 jours',
        highlighted: true,
        features: [
          { label: 'File de confirmation COD', included: true },
          { label: 'Commandes & fiches clients', included: true },
          { label: 'Reporting de base', included: true },
          { label: 'Jusqu’à 30 membres d’équipe', included: true },
          { label: 'Workflow Pack & Pick', included: true },
          { label: 'Cockpit livraison', included: true },
          { label: 'Analytics ROAS & marge', included: true },
          { label: 'Intégration Meta Ads', included: true },
          { label: 'Module Finance & RH', included: false },
        ],
      },
      {
        id: 'scale',
        badge: 'Populaire',
        badgeVariant: 'popular',
        name: 'Scale',
        description:
          'Accès complet à la plateforme, multi-pays et onboarding premium pour les opérations à grande échelle.',
        monthlyPrice: 119,
        annualPrice: 89,
        compareAtPrice: null,
        cta: 'Essai gratuit 7 jours',
        highlighted: false,
        features: [
          { label: 'File de confirmation COD', included: true },
          { label: 'Commandes & fiches clients', included: true },
          { label: 'Reporting de base', included: true },
          { label: 'Membres d’équipe illimités', included: true },
          { label: 'Workflow Pack & Pick', included: true },
          { label: 'Cockpit livraison', included: true },
          { label: 'Analytics ROAS & marge', included: true },
          { label: 'Intégration Meta Ads', included: true },
          { label: 'Module Finance & RH', included: true },
        ],
      },
    ],
  },
  cta: {
    title: 'Boostez votre activité e-commerce avec AfterLead.',
    subtitle: 'Rejoignez les marchands MENA qui pilotent leur e-commerce avec précision.',
    primary: 'Démarrer gratuitement',
    secondary: "Contacter l'équipe",
  },
  footer: {
    tagline: 'ERP e-commerce pour le MENA',
    product: 'Produit',
    resources: 'Ressources',
    company: 'Entreprise',
    legal: 'Légal',
    features: 'Fonctionnalités',
    integrations: 'Intégrations',
    pricing: 'Tarifs',
    docs: 'Documentation',
    blog: 'Blog',
    support: 'Support',
    about: 'À propos',
    contact: 'Contact',
    careers: 'Carrières',
    privacy: 'Confidentialité',
    terms: 'CGU',
    dataDeletion: 'Suppression des données',
    copyright: '© 2026 Flow creative',
    productBy: 'After Lead est édité par',
  },
  theme: {
    light: 'Activer le thème clair',
    dark: 'Activer le thème sombre',
  },
  lang: {
    label: 'Choisir la langue',
    fr: 'Français',
    en: 'English',
    ar: 'العربية',
    floatingBar: 'Langue et thème',
  },
}
