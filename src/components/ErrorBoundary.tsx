import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application error caught by ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-dvh w-screen items-center justify-center bg-[#040917] p-6 text-center text-slate-100">
          <div className="card-cartoon max-w-md rounded-3xl bg-[#0d1b3a] p-6">
            <h1 className="font-display text-2xl font-bold text-[#fde047]">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-slate-200">
              Please reload xClaus to reconnect to the live map.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-3d-gold mt-5 inline-flex min-h-[44px] items-center justify-center rounded-2xl px-5 py-2 font-display text-sm font-bold"
            >
              Reload xClaus
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
