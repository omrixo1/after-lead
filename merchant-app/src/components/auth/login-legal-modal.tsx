import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@afterlead/ui'
import { ExternalLink, X } from 'lucide-react'

import { useI18n, type MessageKey } from '@/lib/i18n'
import { LANDING_ROUTES } from '@/lib/legal-constants'
import { cn } from '@/lib/utils'

const LANDING_URL = (import.meta.env.VITE_LANDING_URL as string | undefined)?.replace(/\/$/, '') ?? 'https://afterlead.io'

export type LoginLegalDoc = 'terms' | 'privacy'

const DOC_META: Record<LoginLegalDoc, { titleKey: MessageKey; path: string; externalLabelKey: MessageKey }> = {
  terms: {
    titleKey: 'auth.legal.termsTitle',
    path: LANDING_ROUTES.terms,
    externalLabelKey: 'auth.legal.openTerms',
  },
  privacy: {
    titleKey: 'auth.legal.privacyTitle',
    path: LANDING_ROUTES.privacy,
    externalLabelKey: 'auth.legal.openPrivacy',
  },
}

type LoginLegalModalProps = {
  doc: LoginLegalDoc | null
  onOpenChange: (open: boolean) => void
}

/** Legal documents live on afterlead.io (single source of truth); the modal only points to them. */
export function LoginLegalModal({ doc, onOpenChange }: LoginLegalModalProps) {
  const { t } = useI18n()
  const open = doc !== null
  const meta = doc ? DOC_META[doc] : null
  const externalUrl = meta ? `${LANDING_URL}${meta.path}` : ''

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="z-[100] bg-black/70 backdrop-blur-[2px]"
        className={cn('z-[101] w-[min(calc(100vw-2rem),480px)] max-w-none border-white/10 bg-[#0c0c0c] shadow-2xl')}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {meta ? (
          <>
            <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
              <div>
                <DialogTitle className="text-base font-semibold tracking-normal text-white">
                  {t(meta.titleKey)}
                </DialogTitle>
                <DialogDescription className="mt-1 text-xs text-white/45">{t('auth.legal.info')}</DialogDescription>
              </div>
              <DialogClose
                type="button"
                className="rounded-lg p-1.5 text-white/55 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/25"
                aria-label={t('common.close')}
              >
                <X className="size-4" />
              </DialogClose>
            </div>

            <div className="space-y-4 px-5 py-5">
              <p className="text-sm leading-relaxed text-white/70">{t('auth.legal.onSite')}</p>
              <a
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-sm font-semibold text-neutral-950 transition-colors hover:bg-white/90"
              >
                {t(meta.externalLabelKey)}
                <ExternalLink className="size-3.5 shrink-0" aria-hidden />
              </a>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
