import Link from 'next/link'

export default function Home() {
  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#1F2937] antialiased">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <span className="text-xl font-semibold tracking-tight text-[#121212]">
          AfterLead
        </span>
        <Link
          href="https://app.afterlead.io"
          className="rounded-lg bg-[#0D9488] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#0f766e]"
        >
          Ouvrir l&apos;ERP
        </Link>
      </header>

      <main className="mx-auto max-w-5xl px-6 pb-24 pt-16">
        <p className="text-sm font-medium uppercase tracking-wide text-[#0D9488]">
          ERP e-commerce
        </p>
        <h1 className="mt-4 max-w-2xl text-4xl font-semibold leading-tight tracking-tight text-[#121212] sm:text-5xl">
          Pilotez commandes COD, stock et fulfillment depuis un seul espace.
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#4B5563]">
          Landing page Next.js — projet indépendant du dashboard Vite (
          <code className="rounded bg-white px-1.5 py-0.5 text-sm">frontend/</code>
          ).
        </p>
        <div className="mt-10 flex flex-wrap gap-4">
          <Link
            href="https://app.afterlead.io"
            className="inline-flex h-12 items-center justify-center rounded-lg bg-[#0D9488] px-6 text-sm font-medium text-white transition hover:bg-[#0f766e]"
          >
            Accéder à l&apos;application
          </Link>
          <a
            href="mailto:contact@afterlead.io"
            className="inline-flex h-12 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white px-6 text-sm font-medium text-[#374151] transition hover:bg-[#F9FAFB]"
          >
            Nous contacter
          </a>
        </div>
      </main>
    </div>
  )
}
