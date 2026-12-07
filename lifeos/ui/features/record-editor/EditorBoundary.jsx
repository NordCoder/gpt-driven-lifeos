import React from 'react';

export class EditorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="modal-backdrop">
        <div className="editor-modal">
          <h2>Could not open editor</h2>
          <p>Close this window and try again.</p>
          <button className="add" onClick={this.props.onClose}>
            Close
          </button>
        </div>
      </div>
    ) : (
      this.props.children
    );
  }
}
