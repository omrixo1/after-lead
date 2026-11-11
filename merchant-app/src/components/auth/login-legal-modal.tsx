import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, SkeletonText } from '@afterlead/ui'
import { ExternalLink, X } from 'lucide-react'
import { lazy, Suspense } from 'react'

import { LegalBody } from '@/components/auth/legal-doc-ui'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

import { LANDING_ROUTES } from '@/lib/legal-constants'

const LoginPrivacyContent = lazy(() =>
  import('@/components/auth/login-privacy-content').then((m) => ({
    default: m.LoginPrivacyContent,
  })),
)
const LoginTermsContent = lazy(() =>
  import('@/components/auth/login-terms-content').then((m) => ({
    default: m.LoginTermsContent,
  })),
)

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

function LoginLegalDocBody({ doc }: { doc: LoginLegalDoc }) {
  switch (doc) {
    case 'terms':
      return <LoginTermsContent />
    case 'privacy':
      return <LoginPrivacyContent />
  }
}

type LoginLegalModalProps = {
  doc: LoginLegalDoc | null
  onOpenChange: (open: boolean) => void
}

export function LoginLegalModal({ doc, onOpenChange }: LoginLegalModalProps) {
  const { t } = useI18n()
  const open = doc !== null
  const meta = doc ? DOC_META[doc] : null
  const externalUrl = meta ? `${LANDING_URL}${meta.path}` : ''

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="z-[100] bg-black/70 backdrop-blur-[2px]"
        className={cn(
          'z-[101] max-h-[min(88vh,820px)] w-[min(calc(100vw-2rem),720px)] max-w-none border-white/10 bg-[#0c0c0c] shadow-2xl',
        )}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
          {meta && doc ? (
            <>
              <div className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
                <div>
                  <DialogTitle className="text-base font-semibold tracking-normal text-white">
                    {t(meta.titleKey)}
                  </DialogTitle>
                  <DialogDescription className="mt-1 text-xs text-white/45">
                    {t('auth.legal.info')}
                  </DialogDescription>
                </div>
                <DialogClose
                  type="button"
                  className="rounded-lg p-1.5 text-white/55 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/25"
                  aria-label={t('common.close')}
                >
                  <X className="size-4" />
                </DialogClose>
              </div>

              <div className="legal-doc-scroll min-h-0 flex-1 overflow-y-auto bg-[#0c0c0c] px-5 py-5">
                <LegalBody>
                  <Suspense
                    fallback={
                      <SkeletonText lines={8} className="py-6" lineClassName="bg-white/10 dark:bg-white/10" />
                    }
                  >
                    <LoginLegalDocBody doc={doc} />
                  </Suspense>
                </LegalBody>
              </div>

              <div className="flex shrink-0 items-center justify-between gap-3 border-t border-white/10 px-5 py-3">
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-white/60 underline decoration-white/30 underline-offset-2 transition-colors hover:text-white hover:decoration-white/60"
                >
                  {t(meta.externalLabelKey)}
                  <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                </a>
                <DialogClose
                  type="button"
                  className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/[0.08]"
                >
                  {t('common.close')}
                </DialogClose>
              </div>
            </>
          ) : null}
      </DialogContent>
    </Dialog>
  )
}
