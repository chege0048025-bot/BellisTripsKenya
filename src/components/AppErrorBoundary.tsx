import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[BellisTrips UI Recovery]', error.message, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false });
  };

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#0b0d10] text-zinc-100 flex items-center justify-center px-5">
        <div className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-900/90 p-7 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-black tracking-tight text-white">
            BellisTrips recovered safely
          </h1>
          <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
            A display hiccup interrupted this screen, and your cart and account remain protected. Tap below to continue.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={this.handleReset}
              className="flex-1 rounded-2xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-sm font-bold text-white hover:bg-zinc-700 transition"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-500 px-4 py-3 text-sm font-black text-zinc-950 hover:bg-amber-400 transition"
            >
              <RefreshCw className="h-4 w-4" />
              Reload App
            </button>
          </div>
        </div>
      </div>
    );
  }
}
