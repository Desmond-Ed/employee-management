import { Component } from "react";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || "An unexpected rendering error occurred.",
    };
  }

  handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="auth-page">
          <div className="card" role="alert" style={{ width: "100%", maxWidth: "460px" }}>
            <div className="card-header">
              <div>
                <h1 className="card-title">Something went wrong</h1>
                <p className="card-subtitle">
                  The workspace encountered an unexpected error.
                </p>
              </div>
            </div>
            <div className="card-body" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <p className="text-muted font-mono">{this.state.message}</p>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button type="button" className="btn btn-primary" onClick={this.handleReset}>
                  Try again
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => window.location.assign("/")}
                >
                  Return home
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
