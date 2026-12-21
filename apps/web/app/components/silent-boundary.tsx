import { Component, type ReactNode } from "react";

/** Hides an optional part of the page if it throws, so the rest stays on screen. */
export class SilentBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
