import React from 'react';
import { Check, Paperclip, X } from 'lucide-react';

export function TaskDraftFiles({ files, onRemove, upload, busy }) {
  if (!files.length) return null;
  return (
    <div className="task-draft-files" role="group" aria-label="Task attachments">
      {files.map((file, index) => (
        <div key={index}>
          {index < upload?.index ? (
            <Check size={16} aria-label="Uploaded" />
          ) : (
            <Paperclip size={16} aria-hidden="true" />
          )}
          <span>{file.name}</span>
          {!upload && (
            <button
              type="button"
              className="ghost-button"
              aria-label={'Remove ' + file.name}
              onClick={() => onRemove(index)}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      ))}
      {upload && (
        <small role="status">
          {busy ? 'Uploading' : 'Stopped at'} file {upload.index + 1} of {files.length}
        </small>
      )}
    </div>
  );
}
