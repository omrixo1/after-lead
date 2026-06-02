/** Placeholder léger pendant le chargement différé des sections sous le hero. */
export function HomeBelowFoldLoader() {
  return (
    <div className="landing-below-fold-loader" aria-hidden>
      <div className="h-16 border-y border-border bg-background" />
      <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-16">
        <div className="mx-auto h-8 max-w-md rounded-lg bg-foreground/[0.04]" />
        <div className="mx-auto h-32 max-w-2xl rounded-2xl bg-foreground/[0.03]" />
      </div>
    </div>
  )
}
