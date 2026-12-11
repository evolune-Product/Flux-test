import { Component } from 'react';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary] Caught error:', error, info);
  }

  handleReset() {
    this.setState({ hasError: false, error: null });
    window.location.href = '/';
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-fq-app flex items-center justify-center p-4">
          <div className="bg-fq-raised border border-fq-line rounded-md p-10 max-w-md w-full text-center shadow-2xl">
            <div className="w-16 h-16 bg-fq-fail-bg rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-8 h-8 text-fq-fail" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            </div>
            <h2 className="text-[15px] font-semibold text-fq-text mb-2">Something went wrong</h2>
            <p className="text-fq-muted text-[13px] mb-2">
              This module ran into an unexpected error. Your other modules are unaffected.
            </p>
            {this.state.error && (
              <p className="text-fq-fail text-xs font-mono bg-fq-panel rounded px-4 py-2 mb-6 break-all">
                {this.state.error.message}
              </p>
            )}
            <button
              onClick={() => this.handleReset()}
              className="bg-fq-app text-fq-text font-semibold px-4 py-2.5 rounded transition-all duration-200"
            >
              Go back to Dashboard
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
