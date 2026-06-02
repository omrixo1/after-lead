import { Dialog as DialogPrimitive } from 'radix-ui'
import { ExternalLink, X } from 'lucide-react'

import { LegalBody } from '@/components/auth/legal-doc-ui'
import { LoginPrivacyContent } from '@/components/auth/login-privacy-content'
import { LoginTermsContent } from '@/components/auth/login-terms-content'
import { cn } from '@/lib/utils'

import { LANDING_ROUTES } from '@/lib/legal-constants'

const LANDING_URL = (import.meta.env.VITE_LANDING_URL as string | undefined)?.replace(/\/$/, '') ?? 'https://afterlead.io'

export type LoginLegalDoc = 'terms' | 'privacy'

const DOC_META: Record<
  LoginLegalDoc,
  { title: string; path: string; externalLabel: string }
> = {
  terms: {
    title: 'Terms of Service',
    path: LANDING_ROUTES.terms,
    externalLabel: 'Open full terms on afterlead.io',
  },
  privacy: {
    title: 'Privacy Policy',
    path: LANDING_ROUTES.privacy,
    externalLabel: 'Open full privacy policy on afterlead.io',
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
  const open = doc !== null
  const meta = doc ? DOC_META[doc] : null
  const externalUrl = meta ? `${LANDING_URL}${meta.path}` : ''

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-[101] flex max-h-[min(88vh,820px)] w-[min(calc(100vw-2rem),720px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0c0c0c] shadow-2xl outline-none',
            'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
          )}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          {meta && doc ? (
            <>
              <div className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
                <div>
                  <DialogPrimitive.Title className="text-base font-semibold text-white">
                    {meta.title}
                  </DialogPrimitive.Title>
                  <DialogPrimitive.Description className="mt-1 text-xs text-white/45">
                    After Lead — legal information
                  </DialogPrimitive.Description>
                </div>
                <DialogPrimitive.Close
                  type="button"
                  className="rounded-lg p-1.5 text-white/55 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/25"
                  aria-label="Close"
                >
                  <X className="size-4" />
                </DialogPrimitive.Close>
              </div>

              <div className="legal-doc-scroll min-h-0 flex-1 overflow-y-auto bg-[#0c0c0c] px-5 py-5">
                <LegalBody>
                  <LoginLegalDocBody doc={doc} />
                </LegalBody>
              </div>

              <div className="flex shrink-0 items-center justify-between gap-3 border-t border-white/10 px-5 py-3">
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-white/60 underline decoration-white/30 underline-offset-2 transition-colors hover:text-white hover:decoration-white/60"
                >
                  {meta.externalLabel}
                  <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                </a>
                <DialogPrimitive.Close
                  type="button"
                  className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/[0.08]"
                >
                  Close
                </DialogPrimitive.Close>
              </div>
            </>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

export function loginLegalDocLabel(doc: LoginLegalDoc): string {
  switch (doc) {
    case 'terms':
      return 'terms'
    case 'privacy':
      return 'privacy policy'
  }
}
