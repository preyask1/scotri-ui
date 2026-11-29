// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { wipeLocalData } from "../auth/localData";
import { PRODUCT } from "../brand";

interface State {
  error: Error | null;
}

/**
 * Catches a render error so one broken view shows a calm message with a way back instead of a blank
 * page. Give it a `key` that changes on navigation and it resets itself when the person moves on.
 * `root` is the one around the whole app: it fills the screen and can also clear what this browser saved,
 * for when the saved data itself is what breaks every load.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; label?: string; root?: boolean }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`${PRODUCT} UI error:`, error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const details = `${error.name}: ${error.message}`;
    return (
      <div role="alert" className={`flex flex-1 items-center justify-center p-6 ${this.props.root ? "min-h-screen" : ""}`}>
        <div className="card max-w-md p-6 text-center">
          <h2 className="font-display text-lg font-semibold">Something went wrong{this.props.label ? ` in ${this.props.label}` : ""}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            The page hit a problem it couldn't recover from. Your conversations are safe. Try again, or reload.
          </p>
          <pre className="mt-3 max-h-24 overflow-auto rounded-lg border border-line bg-sunken p-2 text-left font-mono text-[11px] text-muted">{details}</pre>
          <div className="mt-4 flex justify-center gap-2">
            <button className="btn btn-secondary" onClick={() => this.setState({ error: null })}>
              Try again
            </button>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>
              Reload
            </button>
            {this.props.root && (
              <button
                className="btn btn-secondary"
                title={`Removes conversations and settings saved in this browser. Conversations ${PRODUCT} keeps come back from the server.`}
                onClick={() => {
                  wipeLocalData();
                  window.location.reload();
                }}
              >
                Clear saved data and reload
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
