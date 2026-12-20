import React, { Component } from 'react';

export interface ModalErrorBoundaryProps {
  children: React.ReactNode;
  onClose?: () => void;
  isInline?: boolean;
  title?: string;
}

interface ModalErrorBoundaryState {
  hasError: boolean;
}

export class ModalErrorBoundary extends Component<
  ModalErrorBoundaryProps,
  ModalErrorBoundaryState
> {
  state: ModalErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ModalErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo) {
    console.error('Modal Render Error:', error, errorInfo);
  }

  private handleClose = () => {
    this.setState({ hasError: false });
    this.props.onClose?.();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.isInline) {
        return (
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="text-xs bg-rose-500/10 text-rose-400 px-3 py-1.5 rounded-lg border border-rose-500/20 m-2"
          >
            重試載入
          </button>
        );
      }

      return (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-sm z-[10000] flex items-center justify-center p-4 text-xs font-sans">
          <div className="bg-zinc-900 border border-rose-500/50 rounded-2xl p-6 max-w-md w-full text-center space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-rose-400">
              {this.props.title || '彈出視窗載入發生異常'}
            </h3>
            <button
              type="button"
              onClick={this.handleClose}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-lg transition"
            >
              關閉視窗 Close
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
