import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  error: Error | null
}

/** Last-resort UI for unexpected renderer errors (no stack traces shown to the user). */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('PyVisual renderer error', error.message, info.componentStack?.slice(0, 500))
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="text-[15px] font-semibold">Something went wrong in the interface.</p>
        <p className="max-w-md text-[12.5px] text-fg-muted">{this.state.error.message}</p>
        <button
          type="button"
          className="rounded-md bg-accent px-3 py-1.5 text-[12px] font-semibold text-zinc-950"
          onClick={() => this.setState({ error: null })}
        >
          Try again
        </button>
      </div>
    )
  }
}
