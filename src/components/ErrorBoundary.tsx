import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  friendlyMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    friendlyMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendlyMessage = 'Terjadi kesalahan pada aplikasi. Silakan muat ulang halaman.';

    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed.error && parsed.error.toLowerCase().includes('permission')) {
        friendlyMessage =
          'Anda tidak memiliki izin untuk mengakses data ini atau sesi login perlu diperbarui.';
      } else if (parsed.error && parsed.error.toLowerCase().includes('quota')) {
        friendlyMessage =
          'Batas penggunaan harian database telah tercapai. Kuota akan direset keesokan hari.';
      }
    } catch {
      const lower = error.message.toLowerCase();
      if (lower.includes('quota')) {
        friendlyMessage =
          'Batas penggunaan harian database telah tercapai. Kuota akan direset keesokan hari.';
      } else if (lower.includes('permission')) {
        friendlyMessage =
          'Anda tidak memiliki izin untuk mengakses data ini atau sesi login perlu diperbarui.';
      } else if (error.message.trim().length > 0 && error.message.length < 180) {
        friendlyMessage = error.message;
      }
    }

    return {
      hasError: true,
      friendlyMessage,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
            <div className="w-10 h-10 rounded-lg bg-red-50 text-red-600 flex items-center justify-center mb-4">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900 mb-2">
              Terjadi Kendala
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">
              {this.state.friendlyMessage}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
