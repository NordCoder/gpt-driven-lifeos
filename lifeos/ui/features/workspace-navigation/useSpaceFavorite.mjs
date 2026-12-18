import { useRef, useState } from 'react';
import { api, isUnknownOutcome, mutationKey } from '../../shared/api/client.mjs';

export function favoriteTarget(workspace, catalog = {}, confirmed = null) {
  if (workspace.active !== workspace.loadedView || workspace.error) return null;
  const route = workspace.active.split(':')[0];
  const record = {
    area: workspace.selectedArea,
    goal: workspace.selectedGoal,
    project: workspace.selectedProject,
    page: workspace.dashboard?.page,
    home: workspace.dashboard?.page,
  }[route];
  if (!record || record.archived_at) return null;
  const current = (catalog.records?.[record.kind] || []).find((item) => item.id === record.id);
  const latest = [record, current, confirmed?.id === record.id ? confirmed : null]
    .filter(Boolean)
    .reduce((a, b) => (b.revision >= a.revision ? b : a));
  return latest.archived_at ? null : latest;
}

export function useSpaceFavorite({ workspace, catalog, onSaved, onNotice }) {
  const [confirmed, setConfirmed] = useState(null);
  const [phase, setPhase] = useState(null);
  const journal = useRef(null);
  const record = favoriteTarget(workspace, catalog, confirmed);

  async function send(operation) {
    if (journal.current?.saving) return;
    journal.current = { ...operation, saving: true };
    setPhase('saving');
    try {
      const result = await api(operation.action || 'update', operation.args);
      journal.current = null;
      setPhase(null);
      setConfirmed(result.record);
      onSaved(result.record);
      onNotice(
        operation.action === 'archive'
          ? 'Project archived'
          : operation.args.data.favorite
            ? 'Added to Favorites'
            : 'Removed from Favorites',
        2200,
      );
    } catch (caught) {
      if (isUnknownOutcome(caught)) {
        journal.current = { ...operation, saving: false };
        setPhase(operation.action === 'archive' ? 'archive-unknown' : 'unknown');
        onNotice('Change not confirmed. Retry the original request.');
      } else {
        journal.current = null;
        setPhase(null);
        onNotice(caught.code || 'Could not update workspace');
        void catalog.refresh();
        void workspace.load({ background: true });
      }
    }
  }

  return {
    record,
    phase,
    archivePending: phase === 'archive-unknown',
    toggle: () => {
      if (!record || journal.current) return;
      void send({
        args: {
          id: record.id,
          expected_revision: record.revision,
          mutation_key: mutationKey(),
          data: { favorite: !record.data?.favorite },
        },
      });
    },
    archive: () => {
      if (
        record?.kind !== 'Project' ||
        journal.current ||
        !window.confirm('Archive “' + record.title + '”? Related records are preserved.')
      )
        return;
      void send({
        action: 'archive',
        args: { id: record.id, expected_revision: record.revision, mutation_key: mutationKey() },
      });
    },
    retry: () => {
      if (journal.current && !journal.current.saving) void send(journal.current);
    },
  };
}
