import type { ReactNode } from 'react'

type SectionProps = {
  id?: string
  children: ReactNode
  className?: string
  dark?: boolean
}

export function Section({ id, children, className = '', dark = false }: SectionProps) {
  return (
    <section
      id={id}
      className={`px-4 py-16 sm:px-6 md:py-24 ${dark ? 'bg-[#0f0e0d] text-white' : 'bg-white'} ${className}`}
    >
      <div className="mx-auto max-w-[1200px]">{children}</div>
    </section>
  )
}

export function SectionTitle({
  children,
  className = '',
  light = false,
}: {
  children: ReactNode
  className?: string
  light?: boolean
}) {
  return (
    <h2
      className={`text-center text-3xl font-bold tracking-tight sm:text-4xl ${
        light ? 'text-white' : 'text-[#1a1a1a]'
      } ${className}`}
    >
      {children}
    </h2>
  )
}
