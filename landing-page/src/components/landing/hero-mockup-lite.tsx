/** Aperçu statique du dashboard — pas d’état ni de navigation (perf mobile). */
export function HeroMockupLite() {
  return (
    <div className="flex h-full min-h-[200px] overflow-hidden rounded-lg bg-[var(--mock-bg)] text-[var(--mock-t-body)] sm:rounded-xl">
      <div
        className="hidden w-[22%] shrink-0 border-r border-[var(--mock-border)] bg-[var(--mock-sidebar)] sm:flex sm:flex-col sm:gap-2 sm:p-3"
        aria-hidden
      >
        <div className="mb-2 h-2 w-16 rounded bg-[var(--mock-surface)]" />
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className={`h-7 rounded-md ${i === 0 ? 'bg-[var(--mock-nav-active)]' : 'bg-[var(--mock-surface)]'}`}
          />
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="h-3 w-24 rounded bg-[var(--mock-surface)]" />
          <div className="h-7 w-20 rounded-md bg-[var(--mock-card)] ring-1 ring-[var(--mock-border)]" />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="rounded-lg border border-[var(--mock-border)] bg-[var(--mock-card)] p-2.5 sm:p-3"
            >
              <div className="h-2 w-10 rounded bg-[var(--mock-surface)]" />
              <div className="mt-2 h-4 w-14 rounded bg-[var(--mock-t-faint)]/30" />
            </div>
          ))}
        </div>
        <div className="mt-3 flex-1 rounded-lg border border-[var(--mock-border)] bg-[var(--mock-canvas)] p-2 sm:mt-4">
          <div className="flex h-full min-h-[72px] items-end gap-1.5 px-1 pb-1">
            {[40, 55, 35, 70, 48, 62, 44, 58].map((h, i) => (
              <div
                key={i}
                className="flex-1 rounded-sm bg-brand/35"
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
