import { Link } from 'react-router-dom'

import { API_DOCS_URL } from '@/pages/settings/settings-types'
import { cn } from '@/lib/utils'

const linkClass =
  'rounded-sm px-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50'

function Pipe() {
  return <span className="hidden text-border sm:inline" aria-hidden>|</span>
}

/** Pied de page : ancré en bas de la zone contenu (viewport). */
export function AppFooter({ className }: { className?: string }) {
  const year = new Date().getFullYear()

  return (
    <footer
      className={cn(
        'shrink-0 border-t border-border/60 bg-muted/40 py-2.5 text-[11px] leading-snug tracking-wide text-muted-foreground backdrop-blur-sm',
        'dark:bg-muted/25',
        className,
      )}
      role="contentinfo"
    >
      <div className="mx-auto flex w-full max-w-[var(--erp-content-max-width,1642px)] flex-col gap-2 px-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between md:px-5 lg:px-6 xl:px-8">
        <nav className="flex flex-wrap items-center gap-x-2 gap-y-1" aria-label="Liens de pied de page">
          <Link to="/help" className={linkClass}>
            Assistance
          </Link>
          <Pipe />
          <Link to="/history" className={linkClass}>
            Journal d&apos;activité
          </Link>
          <Pipe />
          <a href={API_DOCS_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
            API & documentation
          </a>
          <Pipe />
          <Link to="/help" className={linkClass}>
            Conditions d&apos;utilisation
          </Link>
          <Pipe />
          <Link to="/help" className={linkClass}>
            Confidentialité
          </Link>
          <Pipe />
          <a href="mailto:support@afterlead.com" className={linkClass}>
            Signalement sécurité
          </a>
        </nav>
        <p className="shrink-0 text-muted-foreground sm:text-right">
          © {year} After Lead — ERP opérations
        </p>
      </div>
    </footer>
  )
}
