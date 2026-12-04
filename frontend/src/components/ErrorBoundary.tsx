import { Component, type ErrorInfo, type ReactNode } from "react";
import { Link } from "react-router";
import { useT } from "../i18n";
import { Button } from "./Button";

interface Props {
  children: ReactNode;
  scope?: "card" | "dialog" | "page";
}

interface State { error: Error | null; retryKey: number }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, retryKey: 0 };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep diagnostics local and collapsed; production logging can attach to this hook later.
    console.error("Render error", error, info.componentStack);
  }

  retry = () => this.setState((state) => ({ error: null, retryKey: state.retryKey + 1 }));

  render() {
    if (this.state.error) {
      return <ErrorRecovery error={this.state.error} scope={this.props.scope} onRetry={this.retry} />;
    }
    return <>{this.props.children}</>;
  }
}

function ErrorRecovery({ error, scope, onRetry }: { error: Error; scope?: Props["scope"]; onRetry: () => void }) {
  const t = useT();
  const copy = t.report.renderRecovery;
  if (scope === "page") {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div role="alert" className="rounded-card bg-danger-soft p-5 text-danger-deep ring-1 ring-inset ring-danger-line">
          <h1 className="text-lg font-semibold">{copy.message}</h1>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onRetry}>{copy.retry}</Button>
            <Link to="/" className="inline-flex min-h-tap items-center justify-center rounded-btn bg-primary px-4 font-semibold text-on-primary">{copy.home}</Link>
          </div>
          <TechnicalDetail error={error} copy={copy} />
        </div>
      </div>
    );
  }
  return (
    <div role="alert" className="rounded-xl bg-danger-soft p-4 text-sm text-danger-deep ring-1 ring-inset ring-danger-line">
      <p className="font-semibold">{copy.message}</p>
      <Button className="mt-3" size="sm" variant="secondary" onClick={onRetry}>{copy.retry}</Button>
      <TechnicalDetail error={error} copy={copy} />
    </div>
  );
}

function TechnicalDetail({ error, copy }: { error: Error; copy: { technical: string } }) {
  return (
    <details className="mt-3 text-xs">
      <summary className="cursor-pointer font-semibold">{copy.technical}</summary>
      <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-surface p-2 font-mono">{error.stack || error.message}</pre>
    </details>
  );
}
