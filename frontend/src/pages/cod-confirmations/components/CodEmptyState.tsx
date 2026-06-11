import type { CodPaymentFilter, CodStatusFilter, FinancialFilter } from '@/pages/cod-confirmations/lib/cod-labels'

export type CodEmptyStateProps = {
  debouncedSearch: string
  codStatusFilter: CodStatusFilter
  financialFilter: FinancialFilter
  codPaymentFilter: CodPaymentFilter
  onResetFilters: () => void
}

export function CodEmptyState({
  debouncedSearch,
  codStatusFilter,
  financialFilter,
  codPaymentFilter,
  onResetFilters,
}: CodEmptyStateProps) {
  return (
    <p className="text-sm text-muted-foreground">
      {debouncedSearch.trim() ? (
        <>
          Aucun résultat pour « {debouncedSearch.trim()} »
          {codStatusFilter !== 'all' || financialFilter !== 'all' || codPaymentFilter !== 'all'
            ? ' avec les filtres actifs'
            : ''}
          .{' '}
        </>
      ) : (
        <>Aucune commande ouverte à confirmer (ou aucune ne correspond aux critères). </>
      )}
      <button
        type="button"
        className="font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-2 hover:decoration-foreground"
        onClick={onResetFilters}
      >
        Réinitialiser recherche et filtres
      </button>
    </p>
  )
}
