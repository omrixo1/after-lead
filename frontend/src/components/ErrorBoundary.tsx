import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = { children: ReactNode }
type State = { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI error:', error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto flex min-h-[40vh] max-w-lg flex-col items-center justify-center gap-3 px-4 text-center">
          <h1 className="text-lg font-semibold text-[#1F2937] dark:text-foreground">
            Erreur d&apos;affichage
          </h1>
          <p className="text-sm text-muted-foreground">{this.state.error.message}</p>
          <button
            type="button"
            className="text-sm font-medium text-[#0081FB] underline"
            onClick={() => window.location.reload()}
          >
            Recharger la page
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
