import React from 'react';
import { Spinner } from './Spinner.jsx';
import { Button } from './Button.jsx';

export function LoadingState({ children = 'Loading your workspace' }) {
  return (
    <div className="loading-state ui-page-loading">
      <Spinner size="lg" label={children} />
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
