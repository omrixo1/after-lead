import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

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
    <section id={id} className="scroll-mt-4">
      <h3 className="text-sm font-semibold text-white/90">{title}</h3>
      <div className="mt-2 space-y-2 text-xs leading-relaxed text-white/60">{children}</div>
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
    <div className="mt-3 border-l border-white/10 pl-3">
      <h4 className="text-xs font-medium text-white/75">{title}</h4>
      <div className="mt-1.5 space-y-2">{children}</div>
    </div>
  )
}

export function LegalList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-white/60">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export function LegalCallout({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-[var(--brand-orange)]/30 bg-[var(--brand-orange)]/10 px-3 py-2 text-xs font-medium text-white/85">
      {children}
    </div>
  )
}

export function LegalTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-white/10">
      <table className="w-full min-w-[420px] text-left text-xs">
        <thead>
          <tr className="border-b border-white/10 bg-white/[0.04]">
            {headers.map((header) => (
              <th key={header} className="px-2 py-2 font-semibold text-white/80">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-b border-white/10 last:border-0">
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="px-2 py-2 align-top text-white/55">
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

export function LegalLink({
  href,
  children,
  className,
}: {
  href: string
  children: ReactNode
  className?: string
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn('text-[var(--brand-orange-light)] underline underline-offset-2 hover:text-white', className)}
    >
      {children}
    </a>
  )
}

export function MailLink({ email }: { email: string }) {
  return (
    <a
      href={`mailto:${email}`}
      className="text-[var(--brand-orange-light)] underline underline-offset-2 hover:text-white"
    >
      {email}
    </a>
  )
}

export function LegalBody({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-5 pr-1 text-xs leading-relaxed text-white/60', className)}>{children}</div>
  )
}
