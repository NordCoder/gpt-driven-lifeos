import React from 'react';
import { Button } from './Button.jsx';

export function LoadingState({ children = 'Loading your workspace' }) {
  return (
    <div className="loading-state" role="status">
      <span className="loading-ring" aria-hidden="true" />
      {children}
    </div>
  );
}

export function ErrorState({ title = 'Workspace unavailable', detail, onRetry }) {
  return (
    <div className="error-state" role="alert">
      <h2>{title}</h2>
      <p>{detail}</p>
      {onRetry && <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}
