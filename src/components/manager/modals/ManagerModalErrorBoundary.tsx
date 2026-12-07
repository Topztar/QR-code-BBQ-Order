import React, { Component } from 'react';

export interface ManagerModalErrorBoundaryProps {
  children: React.ReactNode;
  onClose: () => void;
}

interface ManagerModalErrorBoundaryState {
  hasError: boolean;
}

export class ManagerModalErrorBoundary extends Component<
  ManagerModalErrorBoundaryProps,
  ManagerModalErrorBoundaryState
> {
  state: ManagerModalErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ManagerModalErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo) {
    console.error('Modal Render Error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-sm z-[10000] flex items-center justify-center p-4 text-xs font-sans">
          <div className="bg-zinc-900 border border-rose-500/50 rounded-2xl p-6 max-w-md w-full text-center space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-rose-400">彈出視窗載入發生異常</h3>
            <button
              type="button"
              onClick={this.props.onClose}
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
