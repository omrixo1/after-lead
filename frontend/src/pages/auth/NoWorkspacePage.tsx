import { LogOut } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'

export default function NoWorkspacePage() {
  const { logout, user } = useAuth()

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-[#080808] px-6 text-center">
      <div className="max-w-md space-y-4">
        <h1 className="text-xl font-semibold text-white">Espace de travail non assigné</h1>
        <p className="text-sm leading-relaxed text-white/60">
          Votre compte a été créé mais n&apos;a pas encore accès à un espace de travail.
          Contactez votre administrateur.
        </p>
        {user?.email ? (
          <p className="text-xs text-white/40">{user.email}</p>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className="mt-2 border-white/20 bg-transparent text-white hover:bg-white/10"
          onClick={() => logout()}
        >
          <LogOut className="mr-2 size-4" aria-hidden />
          Se déconnecter
        </Button>
      </div>
    </div>
  )
}
