type IdeaDumpStatusBannerProps = {
  loadError: string
  usingLocalFallback: boolean
}

export function IdeaDumpStatusBanner({ loadError, usingLocalFallback }: IdeaDumpStatusBannerProps) {
  return (
    <div role="status">
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100">
        {loadError}
        {usingLocalFallback ? ' — données en cache local.' : '.'}
      </p>
    </div>
  )
}
