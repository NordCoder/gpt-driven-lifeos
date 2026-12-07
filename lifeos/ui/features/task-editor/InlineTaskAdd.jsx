import React, { useContext } from 'react';
import { Plus } from 'lucide-react';
import { InlineTaskContext } from '../../entities/task/contexts.mjs';
import { Button } from '../../shared/ui/Button.jsx';

export function InlineTaskAdd({
  slot,
  defaults = {},
  onAdd,
  className = 'section-add',
  label = 'Add task',
}) {
  const inline = useContext(InlineTaskContext);
  const key = inline?.active + ':' + slot;
  const draft = inline?.drafts.get(key);
  const own = inline?.pending?.key === key;
  const locked = Boolean(own && inline.pending);
  if (!draft) {
    return (
      <button
        type="button"
        className={className}
        aria-label={label}
        onClick={() => (inline ? inline.open(key, defaults) : onAdd('Task', defaults))}
      >
        <Plus size={15} aria-hidden="true" /> Add task
      </button>
    );
  }
  return (
    <form
      className="inline-task-add"
      aria-label="Quick add task"
      onSubmit={(event) => {
        event.preventDefault();
        if (own && inline.pending.phase === 'unknown') inline.retry();
        else inline.submit(key);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !locked) {
          event.preventDefault();
          inline.clear(key);
        }
      }}
    >
      <input
        autoFocus
        aria-label="Task name"
        placeholder="Task name"
        value={draft.title}
        disabled={locked}
        onChange={(event) => inline.change(key, { ...draft, title: event.target.value, error: '' })}
      />
      <div className="inline-task-actions">
        <Button
          type="submit"
          disabled={
            !draft.title.trim() ||
            Boolean(inline.pending && (!own || inline.pending.phase === 'saving'))
          }
        >
          {own && inline.pending.phase === 'unknown' ? 'Retry request' : locked ? 'Saving…' : 'Add'}
        </Button>
        <Button
          variant="ghost"
          disabled={locked}
          onClick={() =>
            onAdd('Task', { ...draft.defaults, initialTitle: draft.title, inlineScope: key })
          }
        >
          More options
        </Button>
        <Button variant="ghost" disabled={locked} onClick={() => inline.clear(key)}>
          Cancel
        </Button>
      </div>
      {draft.error && (
        <p className="form-error" role="alert">
          {draft.error}
        </p>
      )}
      {own && inline.pending.phase === 'unknown' && (
        <p className="form-error" role="alert">
          Result unknown. Retry uses the same request.
        </p>
      )}
    </form>
  );
}
