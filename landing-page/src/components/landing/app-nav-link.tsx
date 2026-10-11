'use client'

import type { AnchorHTMLAttributes, ReactNode } from 'react'

type AppNavLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: string
  children: ReactNode
}

/**
 * Lien externe instantané — pas de motion, pas de transition opacity (meilleure réactivité au clic).
 */
export function AppNavLink({ href, className = '', children, onClick, ...rest }: AppNavLinkProps) {
  return (
    <a
      href={href}
      className={`touch-manipulation ${className}`}
      onClick={onClick}
      {...rest}
    >
      {children}
    </a>
  )
}
