import { Component, type ErrorInfo, type ReactNode } from 'react';

export default class WorkspaceBoundary extends Component<{ children: ReactNode; workspace: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Dashboard workspace failed to render', this.props.workspace, error, info.componentStack);
  }

  componentDidUpdate(previous: Readonly<{ workspace: string }>) {
    if (this.state.failed && previous.workspace !== this.props.workspace) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="dash-card">
        <p role="alert">This workspace couldn’t open.</p>
        <button type="button" className="btn-builder-orange" onClick={() => window.location.reload()}>
          Reload workspace
        </button>
      </section>
    );
  }
}
