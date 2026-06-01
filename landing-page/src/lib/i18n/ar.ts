import type { Dictionary } from './types'

export const ar: Dictionary = {
  locale: 'ar',
  demoMailSubject: 'طلب عرض AfterLead',
  nav: {
    features: 'الميزات',
    integrations: 'التكاملات',
    pricing: 'الأسعار',
    about: 'من نحن',
    login: 'تسجيل الدخول',
    demo: 'طلب عرض',
    openMenu: 'فتح القائمة',
    closeMenu: 'إغلاق القائمة',
    mainNav: 'التنقل الرئيسي',
    mobileNav: 'التنقل على الجوال',
    exploreSection: 'استكشف',
    languageSection: 'اللغة',
    getStartedSection: 'ابدأ الآن',
  },
  hero: {
    badge: 'التجارة الإلكترونية · التوسع · MENA',
    titleLine1: 'Scaling',
    titleLine2: 'e-commerce',
    subtitle:
      'AfterLead يوحّد الطلبات والعمليات والتحليلات والمالية — منظومة متكاملة للعلامات التي تتوسع.',
    ctaPrimary: 'ابدأ مجاناً',
    ctaSecondary: 'شاهد العرض',
    footnote:
      'التجارة الإلكترونية النامية تستحق منظومة بمستوى SaaS. التأكيدات، التسليم، تكامل Shopify وMeta — نظام واحد للمغرب العربي وما بعده.',
  },
  askAi: {
    eyebrow: 'After Lead AI',
    title: 'كيف يمكن لـ After Lead AI مساعدتك؟',
    subtitle:
      'اطرح سؤالك بلغة طبيعية — ROAS، تأكيد COD، التسليم، الهامش. After Lead AI يقرأ بياناتك التشغيلية.',
    inputLabel: 'اطرح سؤالاً على After Lead AI',
    placeholders: [
      'قارن ROAS Meta مع التسليمات الفعلية خلال 30 يوماً…',
      'رتّب أولويات COD — أي الطلبات أؤكدها أولاً؟',
      'أي ناقل يكلّفني أكثر لكل طرد مُسلّم؟',
      'لخّص الهامش حسب حملة Meta هذا الأسبوع',
    ],
    submitLabel: 'إرسال السؤال',
    hint: 'Enter للإرسال · Shift+Enter لسطر جديد',
    chips: [
      {
        label: 'ROAS & Meta',
        prompt: 'قارن ROAS Meta مع التسليمات الفعلية خلال 30 يوماً…',
      },
      {
        label: 'قائمة COD',
        prompt: 'رتّب أولويات COD — أي الطلبات أؤكدها أولاً؟',
      },
      {
        label: 'الناقلون',
        prompt: 'أي ناقل يكلّفني أكثر لكل طرد مُسلّم؟',
      },
      {
        label: 'الهامش',
        prompt: 'لخّص الهامش حسب حملة Meta هذا الأسبوع',
      },
    ],
  },
  features: {
    subtitle: 'الميزات',
    title: 'كل ما يحتاجه فريقك.',
    items: [
      {
        title: 'تأكيد الدفع عند الاستلام',
        description: 'قائمة اتصال، سجل العملاء والتأهيل — في تدفق واحد.',
      },
      {
        title: 'التجهيز والالتقاط',
        description: 'من المستودع إلى العميل — التحضير والتعيين والمتابعة.',
      },
      {
        title: 'التوصيل',
        description: 'داخلي، ناقل خارجي أو مركز fulfillment — لوحة واحدة.',
      },
      {
        title: 'التحليلات',
        description: 'ROAS حقيقي، FCR Meta والهامش — على بيانات COD.',
      },
      {
        title: 'التكاملات',
        description: 'Shopify، Meta Ads — متصلة ببضع نقرات.',
      },
      {
        title: 'المالية والموارد البشرية',
        description: 'التكاليف والأجور والربحية — موحّدة.',
      },
    ],
  },
  stats: {
    orders: 'طلبات معالجة / شهر',
    merchants: 'تجار نشطون',
    satisfaction: 'معدل الرضا',
    countries: 'دول مغطاة',
  },
  testimonial: {
    eyebrow: 'لماذا AfterLead',
    title: 'التجارة الإلكترونية لا تُدار كمتجر تقليدي.',
    body: 'التأكيدات، المرتجعات، تكاليف التوصيل وأداء Meta — كل شيء مترابط. AfterLead يمركز هذه التدفقات لتقرر بناءً على أرقام موثوقة، لا ملفات متفرقة.',
  },
  showcase: {
    subtitle: 'المنتج',
    title: 'منصة واحدة لكل تدفقاتك التشغيلية.',
    items: [
      {
        title: 'أكّد أسرع، خسر أقل.',
        description:
          'فريق الوكلاء لديك يحصل على قائمة تأكيد محسّنة مع الحالات والتذكيرات وسجل المكالمات.',
      },
      {
        title: 'تحليلات دقيقة أخيراً.',
        description:
          'ROAS محسوب على التسليمات الفعلية، FCR Meta حسب الحملة، الهامش بعد COGS والfulfillment.',
      },
      {
        title: 'Fulfillment يناسب نموذجك.',
        description:
          'توصيل داخلي، ناقل خارجي أو مركز fulfillment — اضبط التكاليف وتابع الأداء حسب الوضع.',
      },
    ],
    queue: {
      heading: 'قائمة التأكيد',
      statuses: { toCall: 'للاتصال', confirmed: 'مؤكدة', callback: 'تذكير 14h' },
    },
    analytics: {
      roas: 'ROAS حقيقي',
      fcr: 'FCR Meta',
      margin: 'هامش مساهمة',
      aov: 'متوسط السلة',
    },
    fulfillment: {
      heading: 'أوضاع Fulfillment',
      internal: 'داخلي',
      external: 'خارجي',
      center: 'مركز Fulfillment',
      costInternal: '4,2 TND / طرد',
      costExternal: '6,8 TND / طرد',
      costCenter: '9,1 TND / طرد',
    },
  },
  faq: {
    subtitle: 'الأسئلة الشائعة',
    title: 'أسئلة متكررة',
    items: [
      {
        q: 'هل AfterLead متوافق مع Shopify؟',
        a: 'نعم. اربط متجر Shopify ببضع نقرات لمزامنة الطلبات والحالات والمخزون.',
      },
      {
        q: 'كيف يعمل تأكيد COD؟',
        a: 'يحصل الوكلاء على قائمة اتصال ذات أولوية مع سجل العميل والمحاولات وأسباب التأهيل.',
      },
      {
        q: 'هل يمكنني إدارة عدة دول؟',
        a: 'AfterLead يدعم تعدد الدول مع العملات والناقلين وقواعد التسليم لكل سوق.',
      },
      {
        q: 'هل هناك تجربة مجانية؟',
        a: 'نعم، يمكنك البدء مجاناً ودعوة فريقك بدون بطاقة بنكية.',
      },
    ],
  },
  pricing: {
    pageTitle: 'الأسعار',
    pageSubtitle: 'خطط شفافة لفرق التجارة الإلكترونية COD — وسّع عندما تكون جاهزاً.',
    eyebrow: 'الخطط',
    billingHint: 'وفّر حتى 27% مع الفوترة السنوية',
    recommended: 'موصى به',
    trust: ['بدون بطاقة بنكية', 'تجربة مجانية 7 أيام', 'إلغاء في أي وقت'],
    billing: { annual: 'سنوي', monthly: 'شهري' },
    perMonth: '/ شهر (USD)',
    billedYearly: 'يُدفع سنوياً',
    currency: 'USD',
    plans: [
      {
        id: 'starter',
        badge: 'Starter',
        badgeVariant: 'neutral',
        name: 'Starter',
        description:
          'أدوات أساسية لتأكيد طلبات COD وإدارة فريق صغير. مثالي للعلامات التي تبدأ.',
        monthlyPrice: 39,
        annualPrice: 29,
        compareAtPrice: null,
        cta: 'ابدأ مجاناً',
        highlighted: false,
        features: [
          { label: 'قائمة تأكيد COD', included: true },
          { label: 'سجلات الطلبات والعملاء', included: true },
          { label: 'تقارير أساسية', included: true },
          { label: 'حتى 10 أعضاء في الفريق', included: true },
          { label: 'سير Pack & Pick', included: false },
          { label: 'لوحة التوصيل', included: false },
          { label: 'تحليلات ROAS والهامش', included: false },
          { label: 'تكامل Meta Ads', included: false },
          { label: 'وحدة المالية والموارد البشرية', included: false },
        ],
      },
      {
        id: 'growth',
        badge: 'وفّر 27%',
        badgeVariant: 'save',
        name: 'Growth',
        description:
          'منصة متكاملة للفرق النامية — تأكيدات، fulfillment وتحليلات في مكان واحد.',
        monthlyPrice: 67,
        annualPrice: 49,
        compareAtPrice: 67,
        cta: 'تجربة مجانية 7 أيام',
        highlighted: true,
        features: [
          { label: 'قائمة تأكيد COD', included: true },
          { label: 'سجلات الطلبات والعملاء', included: true },
          { label: 'تقارير أساسية', included: true },
          { label: 'حتى 30 عضواً في الفريق', included: true },
          { label: 'سير Pack & Pick', included: true },
          { label: 'لوحة التوصيل', included: true },
          { label: 'تحليلات ROAS والهامش', included: true },
          { label: 'تكامل Meta Ads', included: true },
          { label: 'وحدة المالية والموارد البشرية', included: false },
        ],
      },
      {
        id: 'scale',
        badge: 'الأكثر شعبية',
        badgeVariant: 'popular',
        name: 'Scale',
        description:
          'وصول كامل للمنصة مع دعم متعدد الدول وإعداد متميز للعمليات الكبيرة.',
        monthlyPrice: 119,
        annualPrice: 89,
        compareAtPrice: null,
        cta: 'تجربة مجانية 7 أيام',
        highlighted: false,
        features: [
          { label: 'قائمة تأكيد COD', included: true },
          { label: 'سجلات الطلبات والعملاء', included: true },
          { label: 'تقارير أساسية', included: true },
          { label: 'أعضاء فريق غير محدودين', included: true },
          { label: 'سير Pack & Pick', included: true },
          { label: 'لوحة التوصيل', included: true },
          { label: 'تحليلات ROAS والهامش', included: true },
          { label: 'تكامل Meta Ads', included: true },
          { label: 'وحدة المالية والموارد البشرية', included: true },
        ],
      },
    ],
  },
  cta: {
    title: 'عزّز تجارتك الإلكترونية مع AfterLead.',
    subtitle: 'انضم إلى تجار MENA الذين يديرون تجارتهم بدقة.',
    primary: 'ابدأ مجاناً',
    secondary: 'تواصل مع الفريق',
  },
  footer: {
    tagline: 'ERP للتجارة الإلكترونية في MENA',
    product: 'المنتج',
    resources: 'الموارد',
    company: 'الشركة',
    legal: 'قانوني',
    features: 'الميزات',
    integrations: 'التكاملات',
    pricing: 'الأسعار',
    docs: 'التوثيق',
    blog: 'المدونة',
    support: 'الدعم',
    about: 'من نحن',
    contact: 'اتصل',
    careers: 'الوظائف',
    privacy: 'الخصوصية',
    terms: 'الشروط',
    dataDeletion: 'حذف البيانات',
    copyright: '© 2026 Flow creative',
    productBy: 'After Lead منشور من قبل',
  },
  theme: {
    light: 'تفعيل الوضع الفاتح',
    dark: 'تفعيل الوضع الداكن',
  },
  lang: {
    label: 'اختر اللغة',
    fr: 'Français',
    en: 'English',
    ar: 'العربية',
    floatingBar: 'اللغة والمظهر',
  },
}
