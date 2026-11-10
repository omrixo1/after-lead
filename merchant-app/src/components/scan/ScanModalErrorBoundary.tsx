import { Component, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { getAppLocale, translate } from '@/lib/i18n'

type ScanRowView = {
  id: string
  raw: string
  message: string
  externalNumber?: string | null
}

type Props = {
  children: ReactNode
  rows: ScanRowView[]
  onRetry?: () => void
}

type State = { failed: boolean }

export class ScanModalErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error('Scan modal:', error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    const rows = this.props.rows
    const locale = getAppLocale()
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 flex-col items-center gap-3 border-b border-neutral-200 px-4 py-6 text-center dark:border-white/10">
          <p className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
            {translate(locale, 'scanUi.crashed')}
          </p>
          <Button
            type="button"
            onClick={() => {
              this.props.onRetry?.()
              this.setState({ failed: false })
            }}
          >
            {translate(locale, 'scanUi.retry')}
          </Button>
        </div>
        <ul className="min-h-0 flex-1 overflow-auto px-4 py-2 text-[13px]">
          {rows.length === 0 ? (
            <li className="py-6 text-center text-neutral-400">{translate(locale, 'scanUi.noScans')}</li>
          ) : (
            rows.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-3 border-b border-neutral-100 py-2 dark:border-white/5"
              >
                <span className="font-mono font-medium">
                  {r.externalNumber || r.raw.slice(0, 24)}
                </span>
                <span className="truncate text-neutral-500">{r.message}</span>
              </li>
            ))
          )}
        </ul>
      </div>
    )
  }
}
