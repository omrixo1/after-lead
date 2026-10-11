'use client'

import Link from 'next/link'
import {
  useCallback,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'

import { Footer } from '@/components/landing/Footer'
import { Navbar } from '@/components/landing/Navbar'
import { useLocale } from '@/components/landing/locale-provider'
import { Reveal, usePrefersReducedMotion } from '@/components/landing/reveal'
import { getApiDocsOrigin, getAppOrigin } from '@/lib/app-url'
import {
  API_DOCS_ORDER_FULL,
  API_DOCS_ORDER_LEGACY,
  API_DOCS_ORDER_MINIMAL,
  API_DOCS_PRODUCTS_RESPONSE,
  SIGN_SNIPPETS,
  SIGN_SNIPPET_LANGS,
  type SignSnippetLang,
} from '@/lib/api-docs-snippets'
import { cn } from '@/lib/cn'
import {
  API_DOCS_ORDER_RESPONSE,
  API_DOCS_PRODUCTS_EXAMPLE,
  API_DOCS_ERROR_EXAMPLE,
  getApiDocsDictionary,
  type ApiErrorDoc,
  type SchemaField,
} from '@/lib/i18n/api-docs'
import { LANDING_BTN_RADIUS } from '@/lib/landing-radius'

import './api-docs-page.css'

const SECTIONS = ['overview', 'formats', 'auth', 'orders', 'products', 'errors', 'limits'] as const

type SectionId = (typeof SECTIONS)[number]

function useApiDocsActiveSection(sectionIds: readonly SectionId[]): SectionId {
  const [active, setActive] = useState<SectionId>(sectionIds[0] ?? 'overview')

  useEffect(() => {
    const elements = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el != null)
    if (elements.length === 0) return

    const pickActive = (entries: IntersectionObserverEntry[]) => {
      const visible = entries
        .filter((e) => e.isIntersecting && e.intersectionRatio > 0)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)
      const top = visible[0]?.target
      if (top?.id && sectionIds.includes(top.id as SectionId)) {
        setActive(top.id as SectionId)
      }
    }

    const observer = new IntersectionObserver(pickActive, {
      rootMargin: '-12% 0px -52% 0px',
      threshold: [0, 0.08, 0.15, 0.3, 0.5],
    })

    for (const el of elements) observer.observe(el)
    return () => observer.disconnect()
  }, [sectionIds])

  return active
}

function ApiDocsSection({
  id,
  sectionIndex,
  children,
}: {
  id: SectionId
  sectionIndex: number
  children: ReactNode
}) {
  const staggerMs = Math.min(sectionIndex * 35, 140)

  return (
    <Reveal
      as="section"
      id={id}
      preset="docs-section"
      variant="fade-up-sm"
      className="api-docs-section"
      style={{ '--api-docs-reveal-delay': `${staggerMs}ms` } as CSSProperties}
    >
      <div className="api-docs-reveal__body">{children}</div>
    </Reveal>
  )
}

function CodeBlock({
  code,
  copyLabel,
  copiedLabel,
}: {
  code: string
  copyLabel: string
  copiedLabel: string
}) {
  const [copied, setCopied] = useState(false)

  const onCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      /* ignore */
    }
  }, [code])

  return (
    <div className="api-docs-code">
      <button type="button" className="api-docs-code__copy" onClick={() => void onCopy()}>
        {copied ? copiedLabel : copyLabel}
      </button>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  )
}

function ErrorCodesTable({
  rows,
  labels,
}: {
  rows: ApiErrorDoc[]
  labels: { http: string; code: string; message: string }
}) {
  return (
    <div className="api-docs-table-wrap">
      <table className="api-docs-table">
        <thead>
          <tr>
            <th>{labels.http}</th>
            <th>{labels.code}</th>
            <th>{labels.message}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.code}>
              <td className="api-docs-table__type">{row.http}</td>
              <td>
                <code className="api-docs-table__field">{row.code}</code>
              </td>
              <td className="api-docs-table__desc">{row.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function SchemaTable({
  fields,
  labels,
}: {
  fields: SchemaField[]
  labels: {
    field: string
    type: string
    required: string
    requiredYes: string
    requiredNo: string
    description: string
  }
}) {
  return (
    <div className="api-docs-table-wrap">
      <table className="api-docs-table">
        <thead>
          <tr>
            <th>{labels.field}</th>
            <th>{labels.type}</th>
            <th>{labels.required}</th>
            <th>{labels.description}</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((row) => (
            <tr key={row.name}>
              <td>
                <code className="api-docs-table__field">{row.name}</code>
              </td>
              <td className="api-docs-table__type">{row.type}</td>
              <td>
                <span
                  className={cn(
                    'api-docs-table__badge',
                    row.required ? 'api-docs-table__badge--yes' : 'api-docs-table__badge--no',
                  )}
                >
                  {row.required ? labels.requiredYes : labels.requiredNo}
                </span>
              </td>
              <td className="api-docs-table__desc">{row.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function LangTabs({
  langs,
  labels,
  copyLabel,
  copiedLabel,
}: {
  langs: SignSnippetLang[]
  labels: Record<SignSnippetLang, string>
  copyLabel: string
  copiedLabel: string
}) {
  const [active, setActive] = useState<SignSnippetLang>('node')

  return (
    <div className="api-docs-lang-tabs">
      <div className="api-docs-lang-tabs__bar" role="tablist">
        {langs.map((lang) => (
          <button
            key={lang}
            type="button"
            role="tab"
            aria-selected={active === lang}
            className={cn('api-docs-lang-tabs__btn', active === lang && 'api-docs-lang-tabs__btn--active')}
            onClick={() => setActive(lang)}
          >
            {labels[lang]}
          </button>
        ))}
      </div>
      <CodeBlock code={SIGN_SNIPPETS[active]} copyLabel={copyLabel} copiedLabel={copiedLabel} />
    </div>
  )
}

function EndpointBlock({
  method,
  path,
  children,
}: {
  method: string
  path: string
  children: ReactNode
}) {
  return (
    <div className="api-docs-endpoint">
      <div className="api-docs-endpoint__head">
        <span className="api-docs-method">{method}</span>
        <span className="api-docs-path">{path}</span>
      </div>
      {children}
    </div>
  )
}

function SectionHeading({
  index,
  title,
}: {
  index: string
  title: string
}) {
  return (
    <header className="api-docs-section__head">
      <div className="api-docs-section__accent" aria-hidden>
        <span className="api-docs-section__line" />
        <span className="api-docs-section__index font-mono">{index}</span>
      </div>
      <h2 className="api-docs-section__title font-display">{title}</h2>
    </header>
  )
}

function Subheading({ children }: { children: ReactNode }) {
  return <p className="api-docs-subheading">{children}</p>
}

export function ApiDocsPageContent() {
  const { locale } = useLocale()
  const t = getApiDocsDictionary(locale)
  const apiBase = getApiDocsOrigin()
  const reduceMotion = usePrefersReducedMotion()
  const activeSection = useApiDocsActiveSection(SECTIONS)

  useEffect(() => {
    if (reduceMotion) return
    document.documentElement.classList.add('api-docs-page--smooth-scroll')
    return () => {
      document.documentElement.classList.remove('api-docs-page--smooth-scroll')
    }
  }, [reduceMotion])

  const navItems = SECTIONS.map((id) => ({
    id,
    label: t.nav[id],
  }))

  return (
    <div className="api-docs-page min-h-dvh">
      <div className="api-docs-page__ambient" aria-hidden>
        <div className="api-docs-page__grid" />
        <div className="api-docs-page__scanlines" />
        <div className="api-docs-page__orb api-docs-page__orb--brand" />
        <div className="api-docs-page__orb api-docs-page__orb--cyan" />
        <div className="api-docs-page__orb api-docs-page__orb--violet" />
      </div>

      <Navbar />

      <main className="relative z-[1] mx-auto max-w-6xl px-4 pb-24 pt-28 sm:px-6 sm:pt-32">
        <Reveal as="div" className="api-docs-hero max-w-3xl" preset="docs-section" variant="fade-up-sm">
          <span className="api-docs-hero__badge">
            <span className="api-docs-hero__badge-dot" aria-hidden />
            {t.badge}
          </span>
          <h1 className="api-docs-hero__title font-display mt-6">
            {t.title}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            {t.subtitle}
          </p>
          <div className="api-docs-hero__actions">
            <div className="api-docs-base-url">
              <span className="api-docs-base-url__label">{t.baseUrlLabel}</span>
              <code className="api-docs-base-url__value">{apiBase}</code>
            </div>
            <Link
              href={`${getAppOrigin()}/settings/developpeurs`}
              className={cn(
                `api-docs-hero__cta inline-flex h-10 items-center justify-center px-5 text-[13px] font-semibold text-white ${LANDING_BTN_RADIUS}`,
                'bg-brand shadow-[0_10px_32px_-10px_rgba(252,90,49,0.55)] transition-transform hover:-translate-y-px',
              )}
            >
              {t.keysCta}
            </Link>
          </div>
        </Reveal>

        <div className="api-docs-layout mt-16 sm:mt-20">
          <nav className="api-docs-mobile-nav" aria-label={t.title}>
            {navItems.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={cn(
                  activeSection === item.id && 'api-docs-mobile-nav__link--active',
                )}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <nav className="api-docs-nav" aria-label={t.title}>
            <p className="api-docs-nav__label font-mono">{t.nav.label}</p>
            {navItems.map((item, i) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={cn(
                  'api-docs-nav__link',
                  activeSection === item.id && 'api-docs-nav__link--active',
                )}
              >
                <span className="api-docs-nav__index font-mono">{String(i + 1).padStart(2, '0')}</span>
                {item.label}
              </a>
            ))}
          </nav>

          <div className="api-docs-sections min-w-0">
            <ApiDocsSection id="overview" sectionIndex={0}>
              <SectionHeading index="01" title={t.overview.title} />
              <p className="api-docs-section__lead">{t.overview.body}</p>
              <ul className="api-docs-bullets">
                {t.overview.bullets.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </ApiDocsSection>

            <ApiDocsSection id="formats" sectionIndex={1}>
              <SectionHeading index="02" title={t.formats.title} />
              <p className="api-docs-section__lead">{t.formats.body}</p>
              <div className="api-docs-callout-grid mt-4">
                <div className="api-docs-callout">
                  <p className="api-docs-callout__label">Content-Type</p>
                  <p className="api-docs-callout__value">{t.formats.contentType}</p>
                </div>
                <div className="api-docs-callout">
                  <p className="api-docs-callout__label">Encoding</p>
                  <p className="api-docs-callout__value">{t.formats.encoding}</p>
                </div>
                <div className="api-docs-callout">
                  <p className="api-docs-callout__label">Dates</p>
                  <p className="api-docs-callout__value">{t.formats.dates}</p>
                </div>
                <div className="api-docs-callout">
                  <p className="api-docs-callout__label">Errors</p>
                  <p className="api-docs-callout__value">{t.formats.errors}</p>
                </div>
              </div>
            </ApiDocsSection>

            <ApiDocsSection id="auth" sectionIndex={2}>
              <SectionHeading index="03" title={t.auth.title} />
              <p className="api-docs-section__lead">{t.auth.body}</p>
              <div className="api-docs-headers">
                {t.auth.headers.map((row) => (
                  <div key={row.name} className="api-docs-header-row">
                    <code>{row.name}</code>
                    <span className="text-sm text-muted-foreground">{row.desc}</span>
                  </div>
                ))}
              </div>
              <Subheading>{t.auth.payloadTitle}</Subheading>
              <div className="mt-2">
                <CodeBlock code={t.auth.payloadFormula} copyLabel={t.copy} copiedLabel={t.copied} />
              </div>
              <ol className="api-docs-steps mt-4">
                {t.auth.steps.map((step, i) => (
                  <li key={step}>
                    <span className="api-docs-steps__n">{i + 1}</span>
                    {step}
                  </li>
                ))}
              </ol>
              <Subheading>{t.auth.examplesTitle}</Subheading>
              <div className="mt-3">
                <LangTabs
                  langs={SIGN_SNIPPET_LANGS}
                  labels={t.auth.langLabels}
                  copyLabel={t.copy}
                  copiedLabel={t.copied}
                />
              </div>
            </ApiDocsSection>

            <ApiDocsSection id="orders" sectionIndex={3}>
              <SectionHeading index="04" title={t.orders.title} />
              <p className="api-docs-section__lead">{t.orders.body}</p>

              <Subheading>{t.orders.parametersTitle}</Subheading>
              <p className="api-docs-section__note">{t.orders.aliasesNote}</p>
              <SchemaTable fields={t.orders.parameters} labels={t.schemaTable} />

              <Subheading>{t.orders.statusTitle}</Subheading>
              <div className="api-docs-status-pills">
                {t.orders.statuses.map((s) => (
                  <code key={s} className="api-docs-status-pill">
                    {s}
                  </code>
                ))}
              </div>

              <Subheading>{t.orders.minimalTitle}</Subheading>
              <EndpointBlock method={t.methodPost} path="/connect/v1/orders">
                <CodeBlock code={API_DOCS_ORDER_MINIMAL} copyLabel={t.copy} copiedLabel={t.copied} />
              </EndpointBlock>

              <Subheading>{t.orders.fullTitle}</Subheading>
              <EndpointBlock method={t.methodPost} path="/connect/v1/orders">
                <CodeBlock code={API_DOCS_ORDER_FULL} copyLabel={t.copy} copiedLabel={t.copied} />
              </EndpointBlock>

              <Subheading>{t.orders.legacyTitle}</Subheading>
              <EndpointBlock method={t.methodPost} path="/connect/v1/orders">
                <CodeBlock code={API_DOCS_ORDER_LEGACY} copyLabel={t.copy} copiedLabel={t.copied} />
              </EndpointBlock>

              <Subheading>{t.orders.responseTitle}</Subheading>
              <CodeBlock code={API_DOCS_ORDER_RESPONSE} copyLabel={t.copy} copiedLabel={t.copied} />
            </ApiDocsSection>

            <ApiDocsSection id="products" sectionIndex={4}>
              <SectionHeading index="05" title={t.products.title} />
              <p className="api-docs-section__lead">{t.products.body}</p>

              <Subheading>{t.products.fieldsTitle}</Subheading>
              <SchemaTable fields={t.products.fields} labels={t.schemaTable} />

              <div className="mt-6">
                <EndpointBlock method={t.methodPost} path="/connect/v1/products">
                  <CodeBlock code={API_DOCS_PRODUCTS_EXAMPLE} copyLabel={t.copy} copiedLabel={t.copied} />
                </EndpointBlock>
              </div>

              <Subheading>{t.products.responseTitle}</Subheading>
              <CodeBlock code={API_DOCS_PRODUCTS_RESPONSE} copyLabel={t.copy} copiedLabel={t.copied} />
            </ApiDocsSection>

            <ApiDocsSection id="errors" sectionIndex={5}>
              <SectionHeading index="06" title={t.errors.title} />
              <p className="api-docs-section__lead">{t.errors.body}</p>
              <Subheading>{t.errors.shapeTitle}</Subheading>
              <p className="api-docs-section__note">{t.errors.shapeNote}</p>
              <CodeBlock code={API_DOCS_ERROR_EXAMPLE} copyLabel={t.copy} copiedLabel={t.copied} />
              <div className="mt-6">
                <ErrorCodesTable rows={t.errors.codes} labels={t.errors.tableLabels} />
              </div>
            </ApiDocsSection>

            <ApiDocsSection id="limits" sectionIndex={6}>
              <SectionHeading index="07" title={t.limits.title} />
              <ul className="api-docs-bullets">
                {t.limits.items.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </ApiDocsSection>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  )
}
