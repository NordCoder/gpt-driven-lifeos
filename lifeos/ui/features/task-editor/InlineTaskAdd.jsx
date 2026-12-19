import React, { useContext } from 'react';
import { Plus } from 'lucide-react';
import { useInlineTrigger } from '../../shared/ui/useInlineTrigger.mjs';
import { InlineTaskContext } from '../../entities/task/contexts.mjs';
import TaskEditor from './TaskEditor.jsx';

export function InlineTaskAdd({
  slot,
  defaults = {},
  onAdd,
  className = 'section-add',
  label = 'Add task',
  sectionTitle,
}) {
  const inline = useContext(InlineTaskContext);
  const key = inline?.active + ':' + slot;
  const draft = inline?.drafts.get(key);
  const trigger = useInlineTrigger(Boolean(draft));
  const own = inline?.pending?.key === key && inline.pending.draft.generation === draft?.generation;
  if (!draft) {
    return (
      <button
        ref={trigger}
        type="button"
        className={className}
        aria-label={label}
        aria-description={sectionTitle}
        onClick={() => {
          if (window.matchMedia?.('(max-width: 760px)').matches && onAdd) {
            onAdd('Task', { ...defaults, inlineScope: key });
          } else if (inline) inline.open(key, defaults);
          else onAdd('Task', defaults);
        }}
      >
        <Plus size={15} aria-hidden="true" /> Add task
      </button>
    );
  }
  const unknown = own && inline.pending.phase === 'unknown';
  return (
    <TaskEditor
      key={key + ':' + draft.generation}
      inline
      desktopMode
      defaults={draft.defaults}
      taskRecords={inline.taskRecords}
      projects={inline.projects}
      sections={inline.sections}
      catalog={inline.catalog}
      busy={Boolean(own && inline.pending.phase === 'saving')}
      submitDisabled={Boolean(inline.pending && !own)}
      error={unknown ? 'Result unknown. Retry uses the same request.' : draft.error}
      onRetry={unknown ? inline.retry : undefined}
      retryLabel={unknown ? 'Retry request' : 'Add task'}
      onClose={() => inline.clear(key)}
      onSubmit={(values) => inline.submit(key, values)}
    />
  );
}
