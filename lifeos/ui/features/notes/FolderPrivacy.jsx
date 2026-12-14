import React, { useState } from 'react';
import { BusyContent } from '../../shared/ui/Spinner.jsx';
import { api, isUnknownOutcome } from '../../shared/api/client.mjs';
import { parseNotesRoute } from './notes-routes.mjs';
import styles from './NotesWorkspace.module.css';

const titles = {
  set: 'Set password',
  unlock: 'Unlock folder',
  lock: 'Lock folder',
  change: 'Change password',
  remove: 'Remove password',
};

export function privacyActions(node, begin, disabled) {
  const commands = !node.privacy
    ? ['set']
    : node.privacy.locked
      ? ['unlock']
      : ['lock', 'change', 'remove'];
  return commands.map((action) => ({
    label: titles[action],
    disabled,
    onSelect: () => begin('privacy', { action, node }),
  }));
}

async function derive(password, salt) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bytes = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: encoder.encode(salt),
      iterations: 600000,
    },
    key,
    256,
  );
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('');
}

export function FolderPrivacy({
  target: { action, node },
  scope,
  onCancel,
  onChange,
  disabled,
  hasUnsavedChanges,
  hint,
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const setting = action === 'set' || action === 'change';
  const needsPassword = setting || action === 'unlock';
  async function submit(event) {
    event.preventDefault();
    if (busy || disabled) return;
    const form = new FormData(event.currentTarget);
    const password = form.get('password');
    if (setting && password !== form.get('confirm')) {
      setError('Passwords do not match.');
      return;
    }
    const { type, ownerId } = parseNotesRoute(scope);
    setBusy(true);
    setError('');
    try {
      const salt = setting ? crypto.randomUUID() : node.privacy.salt;
      const proof = needsPassword ? await derive(password, salt) : undefined;
      // The desktop editor remains mounted while password derivation is pending.
      if (hasUnsavedChanges()) {
        setBusy(false);
        setError('Save changes in this folder first.');
        return;
      }
      await api('folder_lock', {
        action,
        note_scope: type,
        ...(ownerId && { note_owner_id: ownerId }),
        path: node.path,
        ...(needsPassword && { salt, proof }),
      });
      onChange(action, node.path);
    } catch (e) {
      if (isUnknownOutcome(e)) {
        onChange('check', node.path);
        return;
      }
      setError(
        e.field === 'password'
          ? 'Incorrect password. Try again in two seconds.'
          : e.field === 'retry'
            ? 'Wait two seconds before trying again.'
            : 'Could not change protection. Refresh the folder and try again.',
      );
      setBusy(false);
    }
  }
  return (
    <form
      className={styles.createForm}
      aria-label="Folder privacy"
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !busy) {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <strong className={styles.commandTitle}>
        {titles[action]} · {node.name}
      </strong>
      {hint && <small>{hint}</small>}
      {action === 'set' && (
        <small>
          Protects notes and subfolders, including archived items. MCP keeps access. No password
          reset.
        </small>
      )}
      {action === 'change' && (
        <small>
          This folder will lock immediately. Use the new password to reopen it. No password reset.
        </small>
      )}
      {action === 'remove' && (
        <small>
          All notes and subfolders, including archived items, will be accessible without this
          password.
        </small>
      )}
      {needsPassword && (
        <input
          autoFocus
          aria-label="Folder password"
          type="password"
          name="password"
          placeholder={setting ? 'Password · 8+ characters' : 'Password'}
          minLength={8}
          maxLength={256}
          autoComplete={setting ? 'new-password' : 'current-password'}
          required
        />
      )}
      {setting && (
        <input
          aria-label="Confirm password"
          type="password"
          name="confirm"
          placeholder="Confirm password"
          autoComplete="new-password"
          required
        />
      )}
      {error && <p role="alert">{error}</p>}
      <div className={styles.toolbar}>
        <button className="cancel" type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button className="add" type="submit" disabled={disabled || busy}>
          <BusyContent busy={busy}>{titles[action]}</BusyContent>
        </button>
      </div>
    </form>
  );
}
