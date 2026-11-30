import { ManifestsPage } from '@/pages/orders/ManifestsPage'

/** Expédition › Remise — the manifests (the lots live in « Prêt à expédier »). */
export function HandoverWorkspacePage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <ManifestsPage />
    </div>
  )
}
