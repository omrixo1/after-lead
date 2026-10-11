import { Loader2 } from 'lucide-react'
import { useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { openBuilderWebsite } from '@/dashboard/lib/builder-bridge'

/** Ancienne route pages — redirige vers l’ouverture directe du builder (accueil). */
export function WebsitePagesPage() {
  const { websiteId = '' } = useParams<{ websiteId: string }>()
  const navigate = useNavigate()

  useEffect(() => {
    if (!websiteId) {
      navigate('/websites', { replace: true })
      return
    }
    void openBuilderWebsite(websiteId)
      .catch((e: unknown) => {
        window.alert(e instanceof Error ? e.message : 'Impossible d’ouvrir le builder.')
      })
      .finally(() => {
        navigate('/websites', { replace: true })
      })
  }, [websiteId, navigate])

  return (
    <div className="flex justify-center py-24">
      <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Ouverture du builder" />
    </div>
  )
}
