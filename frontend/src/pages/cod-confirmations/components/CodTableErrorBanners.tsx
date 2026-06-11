import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'

export type CodTableErrorBannersProps = {
  tableErrorBanner: string | null
  isStoreConnectionBanner: boolean
  stockMappingWarning: string | null
}

export function CodTableErrorBanners({
  tableErrorBanner,
  isStoreConnectionBanner,
  stockMappingWarning,
}: CodTableErrorBannersProps) {
  return (
    <>
      {tableErrorBanner ? (
        isStoreConnectionBanner ? (
          <StoreConnectionCallout
            className="mb-4"
            title="Boutique indisponible"
            description={tableErrorBanner}
          />
        ) : (
          <p className="mb-4 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {tableErrorBanner}
          </p>
        )
      ) : null}
      {stockMappingWarning ? (
        <p
          className="mb-4 rounded-lg border border-amber-200/80 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
          role="status"
        >
          {stockMappingWarning}
        </p>
      ) : null}
    </>
  )
}
