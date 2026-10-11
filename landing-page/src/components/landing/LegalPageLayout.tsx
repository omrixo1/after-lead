import type { ReactNode } from 'react'

import { Footer } from './Footer'
import { Navbar } from './Navbar'

type LegalPageLayoutProps = {
  title: string
  lastUpdated: string
  children: ReactNode
}

export function LegalPageLayout({ title, lastUpdated, children }: LegalPageLayoutProps) {
  return (
    <>
      <Navbar />
      <main className="min-h-[60vh] bg-background">
        <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16 md:py-24">
          <p className="text-xs text-muted-foreground sm:text-sm">
            Dernière mise à jour&nbsp;: {lastUpdated}
          </p>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-3xl md:text-4xl">
            {title}
          </h1>
          <div className="mt-8 space-y-8 text-sm leading-relaxed text-muted-foreground sm:mt-10 sm:space-y-10 sm:text-base">
            {children}
          </div>
        </article>
      </main>
      <Footer />
    </>
  )
}

export function LegalSection({
  id,
  title,
  children,
}: {
  id?: string
  title: string
  children: ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-lg font-semibold text-foreground sm:text-xl">{title}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  )
}

export function LegalSubsection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className="mt-4 border-l-2 border-border pl-4">
      <h3 className="text-base font-medium text-foreground">{title}</h3>
      <div className="mt-2 space-y-2">{children}</div>
    </div>
  )
}

export function LegalSummaryBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside className="rounded-xl border border-border bg-surface/60 p-4 sm:p-5">
      <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-foreground sm:text-sm">
        {title}
      </h2>
      <div className="mt-3 space-y-2 text-sm leading-relaxed">{children}</div>
    </aside>
  )
}

export function LegalList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export function LegalCallout({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-brand/25 bg-brand/[0.06] px-4 py-3 text-sm font-medium leading-relaxed text-foreground">
      {children}
    </div>
  )
}

export function LegalTableOfContents({
  items,
  title = 'Sommaire',
}: {
  items: { id: string; label: string }[]
  title?: string
}) {
  return (
    <nav aria-label={title} className="rounded-xl border border-border bg-surface/40 p-4 sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-foreground sm:text-sm">
        {title}
      </p>
      <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm">
        {items.map((item) => (
          <li key={item.id}>
            <a href={`#${item.id}`} className="text-brand hover:underline">
              {item.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

export function LegalTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[520px] text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-surface/80">
            {headers.map((header) => (
              <th key={header} className="px-3 py-2.5 font-semibold text-foreground">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-b border-border last:border-0">
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="px-3 py-2.5 align-top text-muted-foreground">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
