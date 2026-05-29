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
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section>
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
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
