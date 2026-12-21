import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';
import { formatBoundaryError, type FormattedBoundaryError } from '@/src/lib/errorFormatter';

export { formatBoundaryError, type FormattedBoundaryError };

interface Props {
  children: ReactNode;
  variant?: 'full' | 'page';
  resetKey?: string;
}

interface State {
  hasError: boolean;
  formatted: FormattedBoundaryError;
}

const INITIAL_STATE: State = {
  hasError: false,
  formatted: { summary: '', detail: null },
};

export class ErrorBoundary extends Component<Props, State> {
  state: State = INITIAL_STATE;

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      formatted: formatBoundaryError(error.message || ''),
    };
  }

  componentDidUpdate(prevProps: Props): void {
    if (
      this.state.hasError &&
      this.props.resetKey !== undefined &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.setState(INITIAL_STATE);
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, info);
  }

  private handleRetry = () => {
    this.setState(INITIAL_STATE);
  };

  render() {
    if (this.state.hasError) {
      const isPage = this.props.variant === 'page';
      return (
        <div
          role="alert"
          aria-live="assertive"
          className={
            isPage
              ? 'py-16 flex items-center justify-center px-4'
              : 'min-h-screen flex items-center justify-center bg-canvas p-6'
          }
        >
          <div className="max-w-md w-full rounded-[var(--cs-radius-card)] border border-line bg-surface p-6 space-y-4 shadow-[var(--cs-shadow-sm)]">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-[var(--cs-radius-button)] bg-danger-soft text-danger-text border border-[var(--cs-danger-border)] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-lg font-semibold text-fg leading-snug">
                  Something went wrong
                </h1>
                <p className="text-xs text-fg-secondary mt-0.5">
                  {this.state.formatted.summary || 'Channel Studio ran into an unexpected problem.'}
                </p>
              </div>
            </div>

            <p className="text-sm text-fg-secondary leading-relaxed">
              Your saved work stays safe. Try reloading this view or returning to your dashboard.
            </p>

            {this.state.formatted.detail && (
              <details className="rounded-[var(--cs-radius-button)] bg-surface-secondary border border-line-subtle px-3 py-2">
                <summary className="text-xs font-medium text-fg-secondary cursor-pointer select-none hover:text-fg transition-colors">
                  Technical details
                </summary>
                <p className="mt-2 text-xs font-mono text-fg-muted break-words leading-relaxed">
                  {this.state.formatted.detail}
                </p>
              </details>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {isPage ? (
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="inline-flex items-center gap-2 h-[var(--cs-control-md)] px-4 text-sm font-medium rounded-[var(--cs-radius-button)] bg-accent text-accent-fg hover:bg-accent-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-focus-ring)]"
                >
                  <RotateCw className="w-4 h-4" aria-hidden="true" />
                  Try again
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-2 h-[var(--cs-control-md)] px-4 text-sm font-medium rounded-[var(--cs-radius-button)] bg-accent text-accent-fg hover:bg-accent-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-focus-ring)]"
                >
                  <RotateCw className="w-4 h-4" aria-hidden="true" />
                  Reload studio
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  this.setState(INITIAL_STATE);
                  window.location.assign('/');
                }}
                className="inline-flex items-center gap-2 h-[var(--cs-control-md)] px-4 text-sm font-medium rounded-[var(--cs-radius-button)] border border-line bg-surface text-fg hover:bg-surface-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-focus-ring)]"
              >
                <Home className="w-4 h-4" aria-hidden="true" />
                Go to dashboard
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
