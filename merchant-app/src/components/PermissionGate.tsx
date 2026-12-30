import type { ReactNode } from 'react'
import { ShieldX } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Button } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { appLandingPath } from '@/lib/app-landing'
import { useI18n } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'

/**
 * Route guard: without the page view key, show Accès refusé.
 * `anyOf`: one listed permission is enough.
 */
export function PermissionGate({
  anyOf,
  children,
}: {
  anyOf: string[]
  children: ReactNode
}) {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const { access, loaded, can } = useMyAccess(token)
  const home = appLandingPath(user, access)

  if (!loaded) return <>{children}</>
  if (!access || access.isAdmin) return <>{children}</>
  if (anyOf.some((key) => can(key))) return <>{children}</>
  if (anyOf.includes('orders.view') && access.viewAssignedOnly) return <>{children}</>
  if (anyOf.includes('confirmation.view') && access.permissions.includes('confirmation.view_assigned')) {
    return <>{children}</>
  }

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 px-6 text-center">
      <ShieldX className="size-10 text-neutral-400" strokeWidth={1.5} />
      <h1 className="text-lg font-medium">{t('permission.denied.title')}</h1>
      <p className="max-w-md text-sm text-neutral-500">{t('permission.denied.body')}</p>
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          void navigator.clipboard?.writeText(t('permission.denied.ask'))
        }}
      >
        {t('permission.denied.ask')}
      </Button>
      <Link to={home} className="mt-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
        {t('permission.denied.home')}
      </Link>
    </div>
  )
}
