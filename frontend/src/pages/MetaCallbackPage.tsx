import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { getApiBase } from '@/lib/api-base'

/**
 * Pont legacy : si Meta redirige encore vers le frontend, on renvoie vers le callback backend
 * (échange code + stockage token chiffré). Le frontend ne doit jamais échanger le code OAuth.
 */
export function MetaCallbackPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const code = searchParams.get('code')
    const state = searchParams.get('state')
    const oauthError = searchParams.get('error')

    if (oauthError) {
      setError(searchParams.get('error_reason') ?? oauthError)
      return
    }

    if (code && state) {
      const q = new URLSearchParams({ code, state })
      window.location.replace(`${getApiBase()}/meta/callback?${q.toString()}`)
      return
    }

    setError(
      'Paramètres OAuth manquants. Configurez META_REDIRECT_URI (ex. https://api.afterlead.io/meta/callback en prod).',
    )
  }, [searchParams])

  if (error) {
    return (
      <div className="mx-auto flex min-h-[40vh] max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-sm text-destructive">{error}</p>
        <button
          type="button"
          className="text-sm font-medium text-[#1F2937] underline dark:text-foreground"
          onClick={() => navigate('/integrations/meta', { replace: true })}
        >
          Retour aux Apps
        </button>
      </div>
    )
  }

  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-6 animate-spin" aria-hidden />
      Redirection vers le serveur…
    </div>
  )
}

export const META_OAUTH_POPUP_MESSAGE_TYPE = 'meta-oauth-result'
