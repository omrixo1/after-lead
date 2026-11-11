import { Shield } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { renderTemplate } from '@/lib/rich-text'

const ADMIN_URL =
  (import.meta.env.VITE_ADMIN_PUBLIC_URL as string | undefined)?.replace(/\/$/, '') ||
  'https://admin.afterlead.io'

/** Compte plateforme connecté sur l’app marchand → redirection vers la console admin. */
export function UseAdminPortalPage() {
  const { logout, user } = useAuth()
  const { t } = useI18n()

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-1 px-4">
      <div className="w-full max-w-md rounded-2xl border border-surface-border bg-surface-2 shadow-card p-8 text-center">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-teal-50 text-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
          <Shield className="size-6" />
        </div>
        <h1 className="text-lg font-semibold">{t('auth.adminPortal.title')}</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-neutral-600 dark:text-neutral-300">
          {renderTemplate(t('auth.adminPortal.body'), {
            email: <span className="font-medium">{user?.email}</span>,
          })}
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Button asChild className="w-full bg-teal-700 hover:bg-teal-800">
            <a href={ADMIN_URL}>{t('auth.adminPortal.open')}</a>
          </Button>
          <Button type="button" variant="outline" className="w-full" onClick={() => logout()}>
            {t('auth.signOut')}
          </Button>
        </div>
      </div>
    </div>
  )
}
