import { isRouteErrorResponse, useRouteError } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { clearChunkReloadFlag } from '@/lib/lazy-with-retry'

function errorMessage(error: unknown): string {
  if (isRouteErrorResponse(error)) {
    return error.statusText || `Erreur ${error.status}`
  }
  if (error instanceof Error) return error.message
  return String(error)
}

export function RouteErrorFallback() {
  const error = useRouteError()
  const message = errorMessage(error)
  const isChunkLoad = /Unexpected end of script|dynamically imported|module script failed/i.test(
    message,
  )

  return (
    <div className="mx-auto flex min-h-svh max-w-lg flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-lg font-semibold text-[#1F2937] dark:text-foreground">
        {isChunkLoad ? 'Mise à jour de l’application' : 'Erreur inattendue'}
      </h1>
      <p className="text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
        {isChunkLoad ? (
          <>
            Safari n’a pas pu charger un fichier JavaScript (souvent après une mise en ligne récente ou un cache
            obsolète). Rechargez la page pour récupérer la dernière version.
          </>
        ) : (
          message
        )}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          type="button"
          onClick={() => {
            clearChunkReloadFlag()
            window.location.reload()
          }}
        >
          Recharger
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            clearChunkReloadFlag()
            window.location.href = '/dashboard'
          }}
        >
          Retour au tableau de bord
        </Button>
      </div>
    </div>
  )
}
