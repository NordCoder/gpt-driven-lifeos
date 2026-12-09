import React, { useEffect, useState } from 'react';
import { Spinner } from '../../shared/ui/Spinner.jsx';
import { queryDashboard } from './query-dashboard.mjs';
import { DashboardPage } from './DashboardPage.jsx';
import { validateDraft } from './builder-model.mjs';

const noop = () => {};

export function BuilderPreview({ value, kinds }) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    const checked = validateDraft(value, kinds);
    if (checked.error) {
      setError(checked.error);
      return;
    }
    setError('');
    const timer = setTimeout(() => {
      void queryDashboard(
        { kind: 'WorkspacePage', title: 'Preview', data: { layout: checked.layout } },
        { kinds },
      ).then(
        (dashboard) => {
          if (current) setSnapshot({ value, dashboard });
        },
        (caught) => {
          if (current) setError(caught.code || 'Could not load preview');
        },
      );
    }, 350);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [value, kinds]);

  return (
    <section className="builder-preview" aria-label="Read-only preview">
      <p className="planning-caption">
        Preview uses current workspace data. Nothing is saved or modified.
      </p>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : snapshot?.value !== value ? (
        <div className="ui-local-loading">
          <Spinner label="Loading preview" />
        </div>
      ) : (
        <div inert>
          <DashboardPage
            dashboard={snapshot.dashboard}
            preview
            onOpen={noop}
            onComplete={noop}
            onAdd={noop}
            onEdit={noop}
          />
        </div>
      )}
    </section>
  );
}
