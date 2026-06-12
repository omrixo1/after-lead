import { ExternalLink, Globe, LayoutTemplate, Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { academyCard } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'
import {
  settingsCardHeaderClass,
  settingsCardHeaderTextClass,
} from '@/pages/settings/settings-shared'

const WEB_BUILDER_URL =
  (import.meta.env.VITE_WEB_BUILDER_URL as string | undefined)?.replace(/\/$/, '') ??
  'http://localhost:3005'

type WebsiteRow = {
  id: string
  name: string
  domain: string
  status: 'draft' | 'published'
  updatedLabel: string
}

/** Données de démo — remplacées par l’API dashboard plus tard. */
const DEMO_WEBSITES: WebsiteRow[] = [
  {
    id: 'demo-1',
    name: 'Boutique COD Tunisie',
    domain: 'boutique.exemple.tn',
    status: 'draft',
    updatedLabel: 'Modifié récemment',
  },
]

function statusLabel(status: WebsiteRow['status']) {
  return status === 'published' ? 'Publié' : 'Brouillon'
}

export function MyWebsitesPage() {
  const openBuilder = () => {
    window.open(WEB_BUILDER_URL, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="w-full space-y-4">
      <article
        className={cn(
          academyCard,
          'mx-auto w-full max-w-6xl overflow-hidden',
          'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300 motion-reduce:animate-none',
        )}
      >
        <header
          className={cn(
            settingsCardHeaderClass,
            'flex flex-col gap-4 border-b border-[#E5E7EB]/80 bg-gradient-to-br from-[#FAFAFA] via-white to-[#FFF7F4]/60 sm:flex-row sm:items-center sm:justify-between dark:border-border/60 dark:from-muted/20 dark:via-card dark:to-orange-950/10',
          )}
        >
          <div className="space-y-1">
            <p className={settingsCardHeaderTextClass}>
              Créez et gérez vos vitrines COD. Le builder After Lead permet de composer
              pages, thème et sections — le catalogue produit viendra du dashboard.
            </p>
          </div>
          <Button
            type="button"
            className="shrink-0 gap-2 bg-[var(--brand-orange)] text-white hover:bg-[var(--brand-orange)]/90"
            onClick={openBuilder}
          >
            <Plus className="size-4" aria-hidden />
            Ouvrir le builder
            <ExternalLink className="size-3.5 opacity-80" aria-hidden />
          </Button>
        </header>

        <div className="space-y-3 p-5 sm:p-6">
          {DEMO_WEBSITES.length === 0 ? (
            <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-[#E5E7EB] px-6 py-14 text-center dark:border-border">
              <div className="flex size-12 items-center justify-center rounded-full bg-[var(--brand-orange)]/10 text-[var(--brand-orange)]">
                <Globe className="size-6" aria-hidden />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">Aucun site pour l&apos;instant</p>
                <p className="max-w-sm text-sm text-muted-foreground">
                  Lancez le builder pour créer votre première boutique en paiement à la
                  livraison.
                </p>
              </div>
              <Button type="button" variant="outline" className="gap-2" onClick={openBuilder}>
                <LayoutTemplate className="size-4" aria-hidden />
                Créer un site
              </Button>
            </div>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {DEMO_WEBSITES.map((site) => (
                <li
                  key={site.id}
                  className="flex flex-col gap-4 rounded-xl border border-[#E8EAED] bg-white p-4 shadow-sm transition-shadow hover:shadow-md dark:border-border dark:bg-card"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-orange)]/10 text-[var(--brand-orange)]">
                        <Globe className="size-5" aria-hidden />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-medium">{site.name}</p>
                        <p className="truncate text-sm text-muted-foreground">{site.domain}</p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                        site.status === 'published'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                          : 'bg-amber-500/10 text-amber-800 dark:text-amber-400',
                      )}
                    >
                      {statusLabel(site.status)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">{site.updatedLabel}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={openBuilder}
                    >
                      Modifier
                      <ExternalLink className="size-3 opacity-70" aria-hidden />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </article>
    </div>
  )
}
