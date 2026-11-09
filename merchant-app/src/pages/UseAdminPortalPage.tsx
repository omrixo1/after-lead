import { Shield } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'

const ADMIN_URL =
  (import.meta.env.VITE_ADMIN_PUBLIC_URL as string | undefined)?.replace(/\/$/, '') ||
  'https://admin.afterlead.io'

/** Compte plateforme connecté sur l’app marchand → redirection vers la console admin. */
export function UseAdminPortalPage() {
  const { logout, user } = useAuth()

  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-50 px-4 dark:bg-neutral-950">
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-8 text-center dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-teal-50 text-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
          <Shield className="size-6" />
        </div>
        <h1 className="text-lg font-semibold">Utilisez admin.afterlead.io</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-neutral-600 dark:text-neutral-300">
          Le compte <span className="font-medium">{user?.email}</span> appartient à l’équipe After Lead.
          La console Super Admin est séparée de l’application marchand.
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Button asChild className="w-full bg-teal-700 hover:bg-teal-800">
            <a href={ADMIN_URL}>Ouvrir After Lead Admin</a>
          </Button>
          <Button type="button" variant="outline" className="w-full" onClick={() => logout()}>
            Se déconnecter
          </Button>
        </div>
      </div>
    </div>
  )
}
