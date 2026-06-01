type DashboardJustMetricPlaceholderPageProps = {
  title: string
}

/** Placeholder JustMetric — métriques dédiées à implémenter. */
export function DashboardJustMetricPlaceholderPage({ title }: DashboardJustMetricPlaceholderPageProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Métriques JustMetric — à venir.</p>
      </div>
      <p className="text-sm text-muted-foreground">
        Cette vue affichera les indicateurs JustMetric pour{' '}
        <span className="font-medium text-foreground">{title}</span>.
      </p>
    </div>
  )
}
