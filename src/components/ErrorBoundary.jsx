import { Component } from 'react';

export default class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Application error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen flex items-center justify-center p-6 bg-gray-50">
          <div role="alert" className="card p-8 max-w-md text-center">
            <h1 className="text-2xl font-bold text-gray-900">We couldn’t open this page</h1>
            <p className="mt-3 text-gray-600">Refresh to load the latest version. Your saved work is still available.</p>
            <button type="button" className="btn-primary mt-6" onClick={() => window.location.reload()}>
              Refresh page
            </button>
            <a className="block mt-4 text-primary underline" href="/dashboard">Go to dashboard</a>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
