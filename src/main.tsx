import { Component, ErrorInfo, ReactNode, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/instrument-serif';
import '@fontsource-variable/inter';
import App from './App';
import './index.css';

// Never clears saved data: a crash shows a reload button and leaves the map alone.
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Map crashed', error, info);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <h1 className="text-xl text-ink">Something went wrong</h1>
        <p className="mt-2 max-w-sm text-sm text-ink-2">Your map is still saved on this device. Reloading usually fixes this.</p>
        <button className="btn-primary mt-5" onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
